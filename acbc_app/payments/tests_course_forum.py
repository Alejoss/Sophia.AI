from datetime import timedelta

from django.contrib.auth.models import User
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from book_clubs.models import (
    DiscussionNodeAccess,
    DiscussionQuestion,
    DiscussionQuestionStatus,
)
from knowledge_paths.models import KnowledgePath, Node
from payments.models import Course, CoursePurchase, CourseStatus
from profiles.models import UserNodeCompletion


class CourseForumAPITests(APITestCase):
    def setUp(self):
        self.staff = User.objects.create_user(username='forumstaff', is_staff=True)
        self.student = User.objects.create_user(username='forumstudent')
        self.other = User.objects.create_user(username='forumother')
        self.stranger = User.objects.create_user(username='forumstranger')
        self.path = KnowledgePath.objects.create(
            title='Camino del foro',
            author=self.staff,
            is_visible=True,
        )
        self.node = Node.objects.create(
            knowledge_path=self.path,
            title='Primera misión',
            media_type='TEXT',
            order=1,
        )
        self.other_path = KnowledgePath.objects.create(
            title='Otro camino',
            author=self.staff,
            is_visible=True,
        )
        self.other_node = Node.objects.create(
            knowledge_path=self.other_path,
            title='Misión ajena',
            media_type='TEXT',
            order=1,
        )
        self.course = Course.objects.create(
            code='foro-curso',
            title='Curso con foro',
            price_usd=40,
            knowledge_path=self.path,
            status=CourseStatus.ACTIVE,
            starts_at=timezone.now() - timedelta(hours=1),
        )
        for user in (self.student, self.other):
            CoursePurchase.objects.create(
                user=user,
                course=self.course,
                price_amount=self.course.price_usd,
                payment_status='PAID',
            )

    def _list(self):
        return reverse('course-discussion-questions', kwargs={'course_code': self.course.code})

    def _detail(self, question_id):
        return reverse(
            'course-discussion-question-detail',
            kwargs={'course_code': self.course.code, 'pk': question_id},
        )

    def test_staff_opens_a_question_and_students_answer_with_post_to_see(self):
        self.client.force_authenticate(user=self.staff)
        created = self.client.post(
            self._list(),
            {
                'body': '¿Qué idea del curso quieres discutir?',
                'status': DiscussionQuestionStatus.OPEN,
                'node': self.node.id,
                'order': 1,
            },
            format='json',
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        question_id = created.data['id']
        self.assertIsNone(created.data['book_club'])
        self.assertEqual(created.data['course'], self.course.id)
        self.assertEqual(created.data['mission_label'], 'Misión 1: Primera misión')
        question = DiscussionQuestion.objects.get(pk=question_id)
        self.assertEqual(question.course_id, self.course.id)
        self.assertIsNone(question.book_club_id)

        self.client.force_authenticate(user=self.student)
        denied = self.client.post(
            self._list(),
            {'body': 'Un estudiante no abre el foro', 'status': 'open'},
            format='json',
        )
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        listing = self.client.get(self._list())
        self.assertEqual(listing.status_code, status.HTTP_200_OK)
        self.assertEqual([item['id'] for item in listing.data], [question_id])

        first = self.client.post(
            f'/api/comments/discussion-question/{question_id}/',
            {'body': 'Mi primera respuesta'},
            format='json',
        )
        self.assertEqual(first.status_code, status.HTTP_201_CREATED, first.data)

        self.client.force_authenticate(user=self.other)
        hidden = self.client.get(f'/api/comments/discussion-question/{question_id}/')
        self.assertEqual(hidden.status_code, status.HTTP_200_OK)
        self.assertEqual(hidden.data, [])
        detail = self.client.get(self._detail(question_id))
        self.assertFalse(detail.data['can_see_answers'])
        self.assertTrue(detail.data['can_answer'])
        self.assertFalse(detail.data['can_manage'])

        posted = self.client.post(
            f'/api/comments/discussion-question/{question_id}/',
            {'body': 'Ahora yo también'},
            format='json',
        )
        self.assertEqual(posted.status_code, status.HTTP_201_CREATED, posted.data)
        unlocked = self.client.get(f'/api/comments/discussion-question/{question_id}/')
        self.assertEqual(len(unlocked.data), 2)

        self.client.force_authenticate(user=self.staff)
        visible = self.client.get(f'/api/comments/discussion-question/{question_id}/')
        self.assertEqual(len(visible.data), 2)
        staff_detail = self.client.get(self._detail(question_id))
        self.assertTrue(staff_detail.data['can_manage'])
        self.assertTrue(staff_detail.data['can_see_answers'])
        self.assertTrue(staff_detail.data['can_answer'])

    def test_students_do_not_see_drafts_and_strangers_cannot_enter(self):
        DiscussionQuestion.objects.create(
            course=self.course,
            body='Borrador',
            status=DiscussionQuestionStatus.DRAFT,
            created_by=self.staff,
        )
        self.client.force_authenticate(user=self.student)
        listing = self.client.get(self._list())
        self.assertEqual(listing.data, [])

        self.client.force_authenticate(user=self.staff)
        staff_listing = self.client.get(self._list())
        self.assertEqual(len(staff_listing.data), 1)
        self.assertEqual(staff_listing.data[0]['status'], 'draft')

        self.client.force_authenticate(user=self.stranger)
        denied = self.client.get(self._list())
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

    def test_question_node_must_belong_to_the_course_path(self):
        self.client.force_authenticate(user=self.staff)
        response = self.client.post(
            self._list(),
            {
                'body': 'Pregunta con la misión de otro camino',
                'status': 'open',
                'node': self.other_node.id,
            },
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def _complete(self, user, node):
        UserNodeCompletion.objects.update_or_create(
            user=user,
            knowledge_path=self.path,
            node=node,
            defaults={'is_completed': True},
        )

    def _open(self, **extra):
        payload = {
            'body': '¿Qué viste en estas misiones?',
            'status': DiscussionQuestionStatus.OPEN,
        }
        payload.update(extra)
        self.client.force_authenticate(user=self.staff)
        response = self.client.post(self._list(), payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        return response.data

    def test_question_without_a_gate_stays_open_to_every_student(self):
        created = self._open()
        self.assertEqual(created['node_access'], DiscussionNodeAccess.EVERYONE)
        self.assertIsNone(created['required_completed_nodes'])
        self.assertIsNone(created['node_gate'])

        self.client.force_authenticate(user=self.student)
        detail = self.client.get(self._detail(created['id']))
        self.assertTrue(detail.data['can_answer'])
        self.assertIsNone(detail.data['node_gate'])

    def test_first_nodes_gate_uses_path_order_not_any_completed_count(self):
        second = Node.objects.create(
            knowledge_path=self.path,
            title='Segunda misión',
            media_type='TEXT',
            order=2,
        )
        third = Node.objects.create(
            knowledge_path=self.path,
            title='Tercera misión',
            media_type='TEXT',
            order=3,
        )
        created = self._open(
            node_access=DiscussionNodeAccess.FIRST_N,
            required_completed_nodes=2,
        )
        question_id = created['id']

        self.client.force_authenticate(user=self.student)
        # Completing only the later mission does not open the first two.
        self._complete(self.student, third)
        detail = self.client.get(self._detail(question_id))
        self.assertTrue(detail.data['node_gate']['locked'])
        self.assertEqual(detail.data['node_gate']['completed'], 0)
        self.assertEqual(detail.data['node_gate']['required'], 2)
        self.assertFalse(detail.data['can_answer'])
        denied = self.client.post(
            f'/api/comments/discussion-question/{question_id}/',
            {'body': 'Todavía no'},
            format='json',
        )
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(denied.data['code'], 'nodes_required')
        hidden = self.client.get(f'/api/comments/discussion-question/{question_id}/')
        self.assertEqual(hidden.data, [])

        self._complete(self.student, self.node)
        self._complete(self.student, second)
        unlocked = self.client.get(self._detail(question_id))
        self.assertFalse(unlocked.data['node_gate']['locked'])
        self.assertEqual(unlocked.data['node_gate']['completed'], 2)
        self.assertTrue(unlocked.data['can_answer'])
        posted = self.client.post(
            f'/api/comments/discussion-question/{question_id}/',
            {'body': 'Ya completé las dos primeras'},
            format='json',
        )
        self.assertEqual(posted.status_code, status.HTTP_201_CREATED, posted.data)

        # Another student who has not finished the first two still cannot read it.
        self.client.force_authenticate(user=self.other)
        still_locked = self.client.get(f'/api/comments/discussion-question/{question_id}/')
        self.assertEqual(still_locked.data, [])

        self.client.force_authenticate(user=self.staff)
        staff_detail = self.client.get(self._detail(question_id))
        self.assertFalse(staff_detail.data['node_gate']['locked'])
        self.assertTrue(staff_detail.data['can_answer'])

    def test_all_nodes_gate_follows_the_missions_that_exist_now(self):
        second = Node.objects.create(
            knowledge_path=self.path,
            title='Segunda misión',
            media_type='TEXT',
            order=2,
        )
        created = self._open(node_access=DiscussionNodeAccess.ALL)
        question_id = created['id']
        self.assertIsNone(created['required_completed_nodes'])

        self._complete(self.student, self.node)
        self.client.force_authenticate(user=self.student)
        partial = self.client.get(self._detail(question_id))
        self.assertTrue(partial.data['node_gate']['locked'])
        self.assertEqual(partial.data['node_gate']['required'], 2)
        self.assertEqual(partial.data['node_gate']['completed'], 1)

        self._complete(self.student, second)
        done = self.client.get(self._detail(question_id))
        self.assertFalse(done.data['node_gate']['locked'])
        self.assertTrue(done.data['can_answer'])

        Node.objects.create(
            knowledge_path=self.path,
            title='Misión nueva',
            media_type='TEXT',
            order=3,
        )
        grew = self.client.get(self._detail(question_id))
        self.assertTrue(grew.data['node_gate']['locked'])
        self.assertEqual(grew.data['node_gate']['required'], 3)
        self.assertFalse(grew.data['can_answer'])

    def test_first_n_requires_a_count_and_status_edits_keep_the_gate(self):
        self.client.force_authenticate(user=self.staff)
        missing = self.client.post(
            self._list(),
            {
                'body': 'Sin número',
                'status': 'open',
                'node_access': DiscussionNodeAccess.FIRST_N,
            },
            format='json',
        )
        self.assertEqual(missing.status_code, status.HTTP_400_BAD_REQUEST)

        created = self._open(
            node_access=DiscussionNodeAccess.FIRST_N,
            required_completed_nodes=5,
        )
        self._complete(self.student, self.node)
        self.client.force_authenticate(user=self.student)
        short_path = self.client.get(self._detail(created['id']))
        self.assertTrue(short_path.data['node_gate']['locked'])
        self.assertEqual(short_path.data['node_gate']['completed'], 1)
        self.assertEqual(short_path.data['node_gate']['required'], 5)
        self.assertFalse(short_path.data['can_answer'])

        self.client.force_authenticate(user=self.staff)
        updated = self.client.patch(
            self._detail(created['id']),
            {'status': DiscussionQuestionStatus.CLOSED},
            format='json',
        )
        self.assertEqual(updated.status_code, status.HTTP_200_OK, updated.data)
        self.assertEqual(updated.data['status'], DiscussionQuestionStatus.CLOSED)
        self.assertEqual(updated.data['node_access'], DiscussionNodeAccess.FIRST_N)
        self.assertEqual(updated.data['required_completed_nodes'], 5)

        opened = self.client.patch(
            self._detail(created['id']),
            {'node_access': DiscussionNodeAccess.EVERYONE},
            format='json',
        )
        self.assertEqual(opened.status_code, status.HTTP_200_OK, opened.data)
        self.assertEqual(opened.data['node_access'], DiscussionNodeAccess.EVERYONE)
        self.assertIsNone(opened.data['required_completed_nodes'])
