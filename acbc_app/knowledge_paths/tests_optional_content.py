from django.contrib.auth.models import User
from django.contrib.contenttypes.models import ContentType
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from comments.models import Comment
from content.models import Content, ContentProfile
from knowledge_paths.models import KnowledgePath, Node, NodeOptionalContent
from profiles.models import UserNodeCompletion
from votes.models import Vote


class NodeOptionalContentAPITests(APITestCase):
    def setUp(self):
        self.author = User.objects.create_user(
            username='author',
            email='author@example.com',
            password='testpass123',
        )
        self.student = User.objects.create_user(
            username='student',
            email='student@example.com',
            password='testpass123',
        )
        self.path = KnowledgePath.objects.create(
            title='Path',
            description='A path',
            author=self.author,
            is_visible=True,
        )
        self.main_content = Content.objects.create(
            original_title='Main lesson',
            media_type='TEXT',
            uploaded_by=self.author,
        )
        self.main_profile = ContentProfile.objects.create(
            content=self.main_content,
            title='Main lesson',
            user=self.author,
        )
        self.extra_content = Content.objects.create(
            original_title='Extra essay',
            media_type='TEXT',
            uploaded_by=self.author,
        )
        self.extra_profile = ContentProfile.objects.create(
            content=self.extra_content,
            title='Extra essay',
            user=self.author,
        )
        self.other_content = Content.objects.create(
            original_title='Second essay',
            media_type='TEXT',
            uploaded_by=self.author,
        )
        self.other_profile = ContentProfile.objects.create(
            content=self.other_content,
            title='Second essay',
            user=self.author,
        )
        self.node = Node.objects.create(
            knowledge_path=self.path,
            content_profile=self.main_profile,
            title='Lesson 1',
            media_type='TEXT',
            order=1,
        )
        self.client.force_authenticate(user=self.author)

    def _optional_payload(self):
        return [
            {
                'kind': 'internal',
                'content_profile_id': self.extra_profile.id,
                'title': 'Read the essay',
            },
            {
                'kind': 'external',
                'url': 'https://example.com/reading',
                'title': 'Outside reading',
            },
        ]

    def _replace(self, items, user=None):
        if user is not None:
            self.client.force_authenticate(user=user)
        url = reverse('knowledge_paths:node-detail', args=[self.path.id, self.node.id])
        return self.client.put(url, {
            'title': self.node.title,
            'optional_contents': items,
        }, format='json')

    def test_author_can_add_internal_and_external_items(self):
        content_count = Content.objects.count()
        response = self._replace(self._optional_payload())
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(Content.objects.count(), content_count)
        kinds = [item['kind'] for item in response.data['optional_contents']]
        self.assertEqual(kinds, ['internal', 'external'])
        internal = response.data['optional_contents'][0]
        external = response.data['optional_contents'][1]
        self.assertEqual(internal['content_id'], self.extra_content.id)
        self.assertEqual(internal['href'], f'/content/{self.extra_content.id}/library')
        self.assertEqual(external['url'], 'https://example.com/reading')
        self.assertEqual(external['href'], 'https://example.com/reading')
        self.assertIsNone(external['content_id'])

    def test_duplicate_saved_content_is_rejected(self):
        response = self._replace([
            {'kind': 'internal', 'content_profile_id': self.extra_profile.id, 'title': 'Once'},
            {'kind': 'internal', 'content_id': self.extra_content.id, 'title': 'Twice'},
        ])
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data['code'], 'duplicate_content')
        self.assertEqual(self.node.optional_contents.count(), 0)

    def test_invalid_website_is_rejected(self):
        response = self._replace([
            {'kind': 'external', 'url': 'not a url', 'title': 'Broken'},
        ])
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data['code'], 'invalid_url')

    def test_other_user_cannot_replace_the_list(self):
        self._replace(self._optional_payload())
        response = self._replace([
            {'kind': 'external', 'url': 'https://example.com/other', 'title': 'Nope'},
        ], user=self.student)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.node.optional_contents.count(), 2)

    def test_omitted_list_is_left_alone_and_path_payload_hides_it(self):
        created = self._replace(self._optional_payload())
        self.assertEqual(created.status_code, status.HTTP_200_OK)
        url = reverse('knowledge_paths:node-detail', args=[self.path.id, self.node.id])
        response = self.client.put(url, {'title': 'Renamed lesson'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data['optional_contents']), 2)
        self.assertEqual(self.node.title and Node.objects.get(pk=self.node.id).title, 'Renamed lesson')

        path_url = reverse('knowledge_paths:knowledge-path-detail', args=[self.path.id])
        path_response = self.client.get(path_url)
        self.assertEqual(path_response.status_code, status.HTTP_200_OK)
        self.assertNotIn('optional_contents', path_response.data['nodes'][0])
        self.assertEqual(path_response.data['nodes'][0]['optional_content_count'], 2)

    def test_review_does_not_complete_the_node(self):
        created = self._replace(self._optional_payload())
        item_id = created.data['optional_contents'][0]['id']
        self.client.force_authenticate(user=self.student)
        url = reverse(
            'knowledge_paths:node-optional-content-review',
            args=[self.path.id, self.node.id, item_id],
        )
        response = self.client.post(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data['reviewed'])
        self.assertFalse(
            UserNodeCompletion.objects.filter(user=self.student, node=self.node, is_completed=True).exists()
        )

        cleared = self.client.delete(url)
        self.assertEqual(cleared.status_code, status.HTTP_200_OK)
        self.assertFalse(cleared.data['reviewed'])

    def test_vote_uses_shared_votes_and_stays_visible_without_review(self):
        created = self._replace(self._optional_payload())
        item = created.data['optional_contents'][0]
        self.assertEqual(item['vote_count'], 0)
        self.assertEqual(item['user_vote'], 0)
        self.assertEqual(self.extra_content.get_vote_count(), 0)
        self.client.force_authenticate(user=self.student)
        vote_url = reverse('votes:optional-content-vote', args=[item['id']])
        denied = self.client.post(vote_url, {'action': 'upvote'}, format='json')
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(denied.data['code'], 'review_required')

        review_url = reverse(
            'knowledge_paths:node-optional-content-review',
            args=[self.path.id, self.node.id, item['id']],
        )
        self.client.post(review_url)
        voted = self.client.post(vote_url, {'action': 'upvote'}, format='json')
        self.assertEqual(voted.status_code, status.HTTP_200_OK, voted.data)
        self.assertEqual(voted.data['vote_count'], 1)
        self.assertEqual(voted.data['user_vote'], 1)
        down = self.client.post(vote_url, {'action': 'downvote'}, format='json')
        self.assertEqual(down.status_code, status.HTTP_200_OK, down.data)
        self.assertEqual(down.data['vote_count'], -1)
        self.assertEqual(down.data['user_vote'], -1)
        self.extra_content.refresh_from_db()
        self.assertEqual(self.extra_content.get_vote_count(), 0)
        content_type = ContentType.objects.get_for_model(Content)
        self.assertFalse(
            Vote.objects.filter(content_type=content_type, object_id=self.extra_content.id).exists()
        )
        optional_type = ContentType.objects.get_for_model(NodeOptionalContent)
        self.assertTrue(
            Vote.objects.filter(content_type=optional_type, object_id=item['id'], value=-1).exists()
        )

        self.client.force_authenticate(user=self.author)
        visible = self.client.get(vote_url)
        self.assertEqual(visible.status_code, status.HTTP_200_OK, visible.data)
        self.assertEqual(visible.data['vote_count'], -1)
        self.assertEqual(visible.data['user_vote'], 0)
        node_url = reverse('knowledge_paths:node-detail', args=[self.path.id, self.node.id])
        node = self.client.get(node_url)
        row = next(entry for entry in node.data['optional_contents'] if entry['id'] == item['id'])
        self.assertEqual(row['vote_count'], -1)
        self.assertEqual(row['user_vote'], 0)
        self.assertFalse(row['reviewed'])

    def test_comment_requires_review(self):
        created = self._replace(self._optional_payload())
        item_id = created.data['optional_contents'][1]['id']
        self.client.force_authenticate(user=self.student)
        comment_url = reverse('comments:node_optional_content_comments', args=[item_id])
        denied = self.client.post(comment_url, {'body': 'Interesting link'}, format='json')
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(denied.data['code'], 'review_required')

        review_url = reverse(
            'knowledge_paths:node-optional-content-review',
            args=[self.path.id, self.node.id, item_id],
        )
        self.client.post(review_url)
        posted = self.client.post(comment_url, {'body': 'Interesting link'}, format='json')
        self.assertEqual(posted.status_code, status.HTTP_201_CREATED, posted.data)
        self.assertEqual(Comment.objects.filter(object_id=item_id).count(), 1)

        self.client.force_authenticate(user=self.author)
        listed = self.client.get(comment_url)
        self.assertEqual(listed.status_code, status.HTTP_200_OK, listed.data)
        self.assertEqual(len(listed.data), 1)
        self.assertEqual(listed.data[0]['body'], 'Interesting link')

        reply_url = reverse('comments:comment_replies', args=[posted.data['id']])
        self.client.force_authenticate(user=self.author)
        blocked_reply = self.client.post(reply_url, {'body': 'Thanks'}, format='json')
        self.assertEqual(blocked_reply.status_code, status.HTTP_403_FORBIDDEN)

        self.client.post(review_url)
        reply = self.client.post(reply_url, {'body': 'Thanks'}, format='json')
        self.assertEqual(reply.status_code, status.HTTP_201_CREATED, reply.data)

    def test_create_node_accepts_optional_contents(self):
        url = reverse('knowledge_paths:node-create', args=[self.path.id])
        response = self.client.post(url, {
            'content_profile_id': self.main_profile.id,
            'title': 'Lesson 2',
            'description': '',
            'optional_contents': self._optional_payload(),
        }, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(len(response.data['optional_contents']), 2)
        self.assertEqual(Node.objects.filter(knowledge_path=self.path).count(), 2)
