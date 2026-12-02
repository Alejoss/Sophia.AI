from datetime import timedelta

from django.contrib.auth.models import User
from django.contrib.contenttypes.models import ContentType
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from comments.models import Comment
from events.models import Event
from knowledge_paths.models import KnowledgePath, Node, NodeOptionalContent
from payments.models import Course, CourseEvent, CoursePurchase, CourseStatus
from profiles.models import UserNodeCompletion
from votes.models import Vote, VoteCount


class CourseAulaAPITests(APITestCase):
    def setUp(self):
        self.staff = User.objects.create_user(
            username='aulastaff', password='pass123', is_staff=True
        )
        self.student = User.objects.create_user(username='aulastudent', password='pass123')
        self.stranger = User.objects.create_user(username='aulastranger', password='pass123')
        self.path = KnowledgePath.objects.create(
            title='Camino del aula',
            author=self.staff,
            is_visible=True,
            reference_price=25,
        )
        Node.objects.create(
            knowledge_path=self.path,
            title='Primera misión',
            media_type='TEXT',
            order=1,
        )
        self.course = Course.objects.create(
            code='aula-ciclo',
            title='Curso del aula',
            price_usd=40,
            public_landing=True,
            knowledge_path=self.path,
            status=CourseStatus.ACTIVE,
            starts_at=timezone.now() + timedelta(days=3),
        )

    def _enroll(self, user):
        return CoursePurchase.objects.create(
            user=user,
            course=self.course,
            price_amount=self.course.price_usd,
            payment_status='PAID',
        )

    def test_stranger_cannot_open_the_classroom(self):
        self.client.force_authenticate(user=self.stranger)
        response = self.client.get(reverse('course-aula', kwargs={'course_code': self.course.code}))
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response.data['code'], 'enrollment_required')

    def test_enrolled_student_waits_until_the_start_date(self):
        self._enroll(self.student)
        self.client.force_authenticate(user=self.student)

        public = self.client.get(reverse('course-detail', kwargs={'course_code': self.course.code}))
        self.assertEqual(public.status_code, status.HTTP_200_OK, public.data)
        self.assertFalse(public.data['has_started'])
        self.assertFalse(public.data['can_enter_aula'])
        self.assertEqual(public.data['aula_path'], '/cursos/aula-ciclo/aula')

        hub = self.client.get(reverse('course-aula', kwargs={'course_code': self.course.code}))
        self.assertEqual(hub.status_code, status.HTTP_200_OK, hub.data)
        self.assertFalse(hub.data['has_started'])
        self.assertTrue(hub.data['is_enrolled'])
        self.assertEqual(hub.data['progress']['total_nodes'], 1)
        self.assertEqual(hub.data['next_mission']['title'], 'Primera misión')
        self.assertEqual(hub.data['optional_missions'], [])

    def test_enrolled_student_enters_after_the_course_starts(self):
        self.course.starts_at = timezone.now() - timedelta(hours=1)
        self.course.save(update_fields=['starts_at'])
        self._enroll(self.student)
        self.client.force_authenticate(user=self.student)

        public = self.client.get(reverse('course-detail', kwargs={'course_code': self.course.code}))
        self.assertTrue(public.data['has_started'])
        self.assertTrue(public.data['can_enter_aula'])

        hub = self.client.get(reverse('course-aula', kwargs={'course_code': self.course.code}))
        self.assertEqual(hub.status_code, status.HTTP_200_OK, hub.data)
        self.assertTrue(hub.data['has_started'])

    def test_staff_can_preview_before_the_start_date(self):
        self.client.force_authenticate(user=self.staff)
        public = self.client.get(reverse('course-detail', kwargs={'course_code': self.course.code}))
        self.assertFalse(public.data['has_started'])
        self.assertTrue(public.data['can_enter_aula'])
        hub = self.client.get(reverse('course-aula', kwargs={'course_code': self.course.code}))
        self.assertEqual(hub.status_code, status.HTTP_200_OK, hub.data)
        self.assertTrue(hub.data['is_staff'])

    def test_paid_path_opens_for_an_enrolled_student(self):
        self._enroll(self.student)
        self.client.force_authenticate(user=self.student)
        url = f'/api/knowledge_paths/{self.path.id}/'

        locked = self.client.get(url)
        self.assertEqual(locked.status_code, status.HTTP_200_OK, locked.data)
        self.assertFalse(locked.data['user_has_access'])

        opened = self.client.get(url, {'course': self.course.code})
        self.assertEqual(opened.status_code, status.HTTP_200_OK, opened.data)
        self.assertTrue(opened.data['user_has_access'])

        wrong = self.client.get(url, {'course': 'otro-curso'})
        self.assertFalse(wrong.data['user_has_access'])

    def test_aula_lists_optional_missions_with_votes_and_comments(self):
        self.course.starts_at = timezone.now() - timedelta(hours=1)
        self.course.save(update_fields=['starts_at'])
        self._enroll(self.student)
        first = Node.objects.get(knowledge_path=self.path)
        second = Node.objects.create(
            knowledge_path=self.path,
            title='Segunda misión',
            media_type='TEXT',
            order=2,
        )
        later = NodeOptionalContent.objects.create(
            node=second,
            kind=NodeOptionalContent.KIND_EXTERNAL,
            url='https://example.com/later',
            title='Lectura de la segunda',
            order=1,
        )
        extra = NodeOptionalContent.objects.create(
            node=first,
            kind=NodeOptionalContent.KIND_EXTERNAL,
            url='https://example.com/extra',
            title='Lectura extra',
            order=1,
        )
        content_type = ContentType.objects.get_for_model(NodeOptionalContent)
        Vote.objects.create(
            user=self.student,
            value=1,
            content_type=content_type,
            object_id=extra.id,
        )
        VoteCount.objects.create(
            content_type=content_type,
            object_id=extra.id,
            vote_count=1,
        )
        Comment.objects.create(
            author=self.student,
            body='Buen enlace',
            content_type=content_type,
            object_id=extra.id,
        )
        Comment.objects.create(
            author=self.staff,
            body='De acuerdo',
            content_type=content_type,
            object_id=extra.id,
        )

        self.client.force_authenticate(user=self.student)
        hub = self.client.get(reverse('course-aula', kwargs={'course_code': self.course.code}))
        self.assertEqual(hub.status_code, status.HTTP_200_OK, hub.data)
        missions = hub.data['optional_missions']
        self.assertEqual([row['title'] for row in missions], ['Lectura extra', 'Lectura de la segunda'])
        self.assertEqual(missions[0]['node_id'], first.id)
        self.assertEqual(missions[0]['node_order'], 1)
        self.assertEqual(missions[0]['node_title'], 'Primera misión')
        self.assertEqual(missions[0]['vote_count'], 1)
        self.assertEqual(missions[0]['user_vote'], 1)
        self.assertEqual(missions[0]['comment_count'], 2)
        self.assertEqual(missions[1]['id'], later.id)
        self.assertEqual(missions[1]['node_order'], 2)
        self.assertEqual(missions[1]['vote_count'], 0)
        self.assertEqual(missions[1]['comment_count'], 0)
        self.assertFalse(missions[0]['reviewed'])

    def test_community_marks_each_completed_mission(self):
        self.course.starts_at = timezone.now() - timedelta(hours=1)
        self.course.save(update_fields=['starts_at'])
        first = Node.objects.get(knowledge_path=self.path)
        second = Node.objects.create(
            knowledge_path=self.path,
            title='Segunda misión',
            media_type='TEXT',
            order=2,
        )
        other_path = KnowledgePath.objects.create(
            title='Otro camino',
            author=self.staff,
            is_visible=True,
            reference_price=0,
        )
        other_node = Node.objects.create(
            knowledge_path=other_path,
            title='No cuenta',
            media_type='TEXT',
            order=1,
        )
        partial = User.objects.create_user(username='parcial', password='pass123')
        finished = User.objects.create_user(username='completo', password='pass123')
        untouched = User.objects.create_user(username='nuevo', password='pass123')
        pending = User.objects.create_user(username='pendiente', password='pass123')
        self._enroll(partial)
        self._enroll(finished)
        self._enroll(untouched)
        CoursePurchase.objects.create(
            user=pending,
            course=self.course,
            price_amount=self.course.price_usd,
            payment_status='PENDING',
        )
        CoursePurchase.objects.create(
            user=None,
            course=self.course,
            price_amount=self.course.price_usd,
            payment_status='PAID',
            receipt_email='guest@example.com',
        )
        UserNodeCompletion.objects.create(
            user=partial,
            knowledge_path=self.path,
            node=first,
            is_completed=True,
        )
        UserNodeCompletion.objects.create(
            user=partial,
            knowledge_path=self.path,
            node=second,
            is_completed=False,
        )
        UserNodeCompletion.objects.create(
            user=partial,
            knowledge_path=other_path,
            node=other_node,
            is_completed=True,
        )
        for node in (first, second):
            UserNodeCompletion.objects.create(
                user=finished,
                knowledge_path=self.path,
                node=node,
                is_completed=True,
            )

        self.client.force_authenticate(user=self.staff)
        response = self.client.get(
            reverse('course-aula-members', kwargs={'course_code': self.course.code})
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        by_name = {row['username']: row for row in response.data}
        self.assertEqual(set(by_name), {'parcial', 'completo', 'nuevo'})
        self.assertEqual(by_name['parcial']['missions_completed'], 1)
        self.assertEqual(by_name['parcial']['missions_total'], 2)
        self.assertEqual(by_name['completo']['missions_completed'], 2)
        self.assertEqual(by_name['completo']['missions_total'], 2)
        self.assertEqual(by_name['nuevo']['missions_completed'], 0)
        self.assertEqual(by_name['nuevo']['missions_total'], 2)

        self.course.knowledge_path = None
        self.course.save(update_fields=['knowledge_path'])
        without_path = self.client.get(
            reverse('course-aula-members', kwargs={'course_code': self.course.code})
        )
        self.assertEqual(without_path.status_code, status.HTTP_200_OK, without_path.data)
        self.assertTrue(all(row['missions_total'] == 0 for row in without_path.data))
        self.assertTrue(all(row['missions_completed'] == 0 for row in without_path.data))

    def test_classroom_uses_the_linked_event_description_when_the_course_has_none(self):
        self.course.starts_at = timezone.now() - timedelta(hours=1)
        self.course.save(update_fields=['starts_at'])
        event = Event.objects.create(
            owner=self.staff,
            title=self.course.title,
            description='Descripción que ya existía en el evento.',
            is_visible=True,
        )
        CourseEvent.objects.create(course=self.course, event=event)
        self._enroll(self.student)
        self.client.force_authenticate(user=self.student)

        hub = self.client.get(reverse('course-aula', kwargs={'course_code': self.course.code}))
        self.assertEqual(hub.status_code, status.HTTP_200_OK, hub.data)
        self.assertEqual(
            hub.data['course']['description'],
            'Descripción que ya existía en el evento.',
        )

