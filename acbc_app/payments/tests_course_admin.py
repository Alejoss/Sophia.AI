from django.contrib.auth.models import User
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from content.models import Topic
from events.models import Event
from knowledge_paths.models import KnowledgePath
from payments.models import Course, CourseEvent


class StaffCourseAdminAPITests(APITestCase):
    def setUp(self):
        self.staff = User.objects.create_user(
            username='coursestaff', password='pass123', is_staff=True
        )
        self.member = User.objects.create_user(username='coursemember', password='pass123')
        self.path = KnowledgePath.objects.create(
            title='Camino del curso',
            author=self.staff,
            is_visible=True,
        )
        self.topic = Topic.objects.create(title='Tema del curso', creator=self.staff)
        self.other_topic = Topic.objects.create(title='Otro tema', creator=self.staff)

    def test_non_staff_cannot_list_or_create(self):
        self.client.force_authenticate(user=self.member)
        listing = self.client.get(reverse('staff-course-list'))
        self.assertEqual(listing.status_code, status.HTTP_403_FORBIDDEN)
        created = self.client.post(
            reverse('staff-course-list'),
            {'title': 'Curso privado'},
            format='json',
        )
        self.assertEqual(created.status_code, status.HTTP_403_FORBIDDEN)

    def test_staff_creates_course_and_links_path_and_topic(self):
        self.client.force_authenticate(user=self.staff)
        created = self.client.post(
            reverse('staff-course-list'),
            {'title': 'Historia viva', 'price_usd': 40, 'public_landing': True},
            format='json',
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        self.assertEqual(created.data['code'], 'historia-viva')
        self.assertEqual(created.data['price_usd'], 40)
        self.assertTrue(created.data['public_landing'])
        self.assertIsNone(created.data['knowledge_path'])
        self.assertIsNone(created.data['topic'])

        code = created.data['code']
        linked = self.client.patch(
            reverse('staff-course-detail', kwargs={'course_code': code}),
            {'knowledge_path': self.path.id, 'topic': self.topic.id},
            format='json',
        )
        self.assertEqual(linked.status_code, status.HTTP_200_OK, linked.data)
        self.assertEqual(linked.data['knowledge_path'], self.path.id)
        self.assertEqual(linked.data['knowledge_path_title'], 'Camino del curso')
        self.assertEqual(linked.data['topic'], self.topic.id)
        self.assertEqual(linked.data['topic_title'], 'Tema del curso')

        cleared = self.client.patch(
            reverse('staff-course-detail', kwargs={'course_code': code}),
            {'topic': None},
            format='json',
        )
        self.assertEqual(cleared.status_code, status.HTTP_200_OK, cleared.data)
        self.assertIsNone(cleared.data['topic'])
        self.assertEqual(cleared.data['knowledge_path'], self.path.id)

        course = Course.objects.get(code=code)
        self.assertEqual(course.knowledge_path_id, self.path.id)
        self.assertIsNone(course.topic_id)

    def test_duplicate_code_is_rejected_and_blank_code_is_unique(self):
        self.client.force_authenticate(user=self.staff)
        first = self.client.post(
            reverse('staff-course-list'),
            {'title': 'Uno', 'code': 'ciclo-uno'},
            format='json',
        )
        self.assertEqual(first.status_code, status.HTTP_201_CREATED, first.data)
        duplicate = self.client.post(
            reverse('staff-course-list'),
            {'title': 'Dos', 'code': 'ciclo-uno'},
            format='json',
        )
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)
        reserved = self.client.post(
            reverse('staff-course-list'),
            {'title': 'Reservado', 'code': 'nuevo'},
            format='json',
        )
        self.assertEqual(reserved.status_code, status.HTTP_400_BAD_REQUEST)

        Course.objects.create(code='historia-viva', title='Ya existe')
        generated = self.client.post(
            reverse('staff-course-list'),
            {'title': 'Historia viva'},
            format='json',
        )
        self.assertEqual(generated.status_code, status.HTTP_201_CREATED, generated.data)
        self.assertEqual(generated.data['code'], 'historia-viva-2')

    def test_code_cannot_change_and_negative_price_is_rejected(self):
        self.client.force_authenticate(user=self.staff)
        course = Course.objects.create(code='fijo', title='Fijo', price_usd=10)
        renamed = self.client.patch(
            reverse('staff-course-detail', kwargs={'course_code': course.code}),
            {'code': 'otro', 'title': 'Fijo editado'},
            format='json',
        )
        self.assertEqual(renamed.status_code, status.HTTP_200_OK, renamed.data)
        self.assertEqual(renamed.data['code'], 'fijo')
        self.assertEqual(renamed.data['title'], 'Fijo editado')
        priced = self.client.patch(
            reverse('staff-course-detail', kwargs={'course_code': course.code}),
            {'price_usd': -1},
            format='json',
        )
        self.assertEqual(priced.status_code, status.HTTP_400_BAD_REQUEST)

    def test_staff_links_and_unlinks_a_meeting(self):
        self.client.force_authenticate(user=self.staff)
        course = Course.objects.create(code='con-reuniones', title='Con reuniones')
        event = Event.objects.create(owner=self.staff, title='Sesión 1', is_visible=True)
        missing = self.client.post(
            reverse('staff-course-events', kwargs={'course_code': course.code}),
            {'event_id': 999999},
            format='json',
        )
        self.assertEqual(missing.status_code, status.HTTP_400_BAD_REQUEST)

        linked = self.client.post(
            reverse('staff-course-events', kwargs={'course_code': course.code}),
            {'event_id': event.id},
            format='json',
        )
        self.assertEqual(linked.status_code, status.HTTP_201_CREATED, linked.data)
        self.assertEqual(linked.data['event_id'], event.id)
        self.assertEqual(linked.data['title'], 'Sesión 1')
        self.assertEqual(CourseEvent.objects.filter(course=course, event=event).count(), 1)

        listing = self.client.get(
            reverse('staff-course-events', kwargs={'course_code': course.code})
        )
        self.assertEqual(listing.status_code, status.HTTP_200_OK)
        self.assertEqual(len(listing.data), 1)

        removed = self.client.delete(
            reverse(
                'staff-course-event-unlink',
                kwargs={'course_code': course.code, 'pk': linked.data['id']},
            )
        )
        self.assertEqual(removed.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(CourseEvent.objects.filter(course=course).exists())

    def test_staff_uploads_and_clears_the_cover(self):
        import io

        from django.core.files.uploadedfile import SimpleUploadedFile
        from PIL import Image

        self.client.force_authenticate(user=self.staff)
        created = self.client.post(
            reverse('staff-course-list'),
            {'title': 'Con portada', 'price_usd': 10},
            format='json',
        )
        code = created.data['code']
        buffer = io.BytesIO()
        Image.new('RGB', (8, 12), (20, 20, 20)).save(buffer, format='PNG')
        cover = SimpleUploadedFile('cover.png', buffer.getvalue(), content_type='image/png')

        uploaded = self.client.patch(
            reverse('staff-course-detail', kwargs={'course_code': code}),
            {'cover_image': cover},
            format='multipart',
        )
        self.assertEqual(uploaded.status_code, status.HTTP_200_OK, uploaded.data)
        cover_url = uploaded.data['cover_image']
        self.assertTrue(cover_url.startswith('http://'), cover_url)
        self.assertIn('/media/course_covers/', cover_url)
        self.assertNotIn('https//', cover_url)

        cleared = self.client.patch(
            reverse('staff-course-detail', kwargs={'course_code': code}),
            {'cover_image': None},
            format='json',
        )
        self.assertEqual(cleared.status_code, status.HTTP_200_OK, cleared.data)
        self.assertIn(cleared.data['cover_image'], (None, ''))

    def test_editor_shows_a_description_stored_on_the_course(self):
        self.client.force_authenticate(user=self.staff)
        course = Course.objects.create(
            code='con-texto',
            title='Con texto',
            description='La descripción propia del curso.',
            knowledge_path=self.path,
            topic=self.topic,
        )
        self.path.description = 'Descripción del camino'
        self.path.save(update_fields=['description'])
        event = Event.objects.create(
            owner=self.staff,
            title='Con texto',
            description='Descripción del evento',
            is_visible=True,
        )
        CourseEvent.objects.create(course=course, event=event)

        response = self.client.get(
            reverse('staff-course-detail', kwargs={'course_code': course.code})
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data['description'], 'La descripción propia del curso.')

    def test_blank_course_description_falls_back_to_the_linked_text(self):
        self.client.force_authenticate(user=self.staff)
        course = Course.objects.create(
            code='sin-texto',
            title='Sin texto propio',
            description='',
            knowledge_path=self.path,
        )
        self.path.description = '  '
        self.path.save(update_fields=['description'])
        other = Event.objects.create(
            owner=self.staff,
            title='Otra sesión',
            description='Una sesión corta.',
            is_visible=True,
        )
        main = Event.objects.create(
            owner=self.staff,
            title='Sin texto propio',
            description='La historia que ya estaba escrita en el evento.',
            is_visible=True,
        )
        CourseEvent.objects.create(course=course, event=other)
        CourseEvent.objects.create(course=course, event=main)

        response = self.client.get(
            reverse('staff-course-detail', kwargs={'course_code': course.code})
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(
            response.data['description'],
            'La historia que ya estaba escrita en el evento.',
        )

        saved = self.client.patch(
            reverse('staff-course-detail', kwargs={'course_code': course.code}),
            {'description': 'Texto editado en el curso.'},
            format='json',
        )
        self.assertEqual(saved.status_code, status.HTTP_200_OK, saved.data)
        self.assertEqual(saved.data['description'], 'Texto editado en el curso.')
        course.refresh_from_db()
        self.assertEqual(course.description, 'Texto editado en el curso.')
