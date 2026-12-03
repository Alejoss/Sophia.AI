from datetime import timedelta

from django.contrib.auth.models import User
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from book_clubs.models import DiscussionQuestion, DiscussionQuestionStatus
from knowledge_paths.models import KnowledgePath, Node
from payments.models import Course, CoursePurchase, CourseStatus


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
