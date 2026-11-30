from datetime import timedelta

from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from events.models import FeaturedEvent
from payments.models import Course, CourseEvent
from tests.factories.events import EventFactory, EventRegistrationFactory
from tests.factories.users import UserFactory
from tests.test_featured_event import banner_file


class SubscriptionBannerAPITest(APITestCase):
    def setUp(self):
        self.owner = UserFactory()
        self.member = UserFactory()
        self.now = timezone.now()
        self.event = EventFactory(
            owner=self.owner,
            is_visible=True,
            title='Curso que empieza pronto',
            date_start=self.now + timedelta(days=2),
            date_end=self.now + timedelta(days=3),
            date_start_has_time=True,
            date_end_has_time=True,
        )
        self.url = reverse('events:event-subscription-banner')
        self.course = Course.objects.get(code='real-historia-bitcoin')

    def _register(self, event=None, user=None):
        return EventRegistrationFactory(user=user or self.member, event=event or self.event)

    def _upcoming(self, **kwargs):
        start = kwargs.pop('date_start', self.now + timedelta(days=20))
        end = kwargs.pop('date_end', start + timedelta(days=1))
        return EventFactory(
            owner=self.owner,
            is_visible=True,
            date_start=start,
            date_end=end,
            date_start_has_time=True,
            date_end_has_time=True,
            **kwargs,
        )

    def test_anonymous_visitor_gets_no_banner(self):
        self._register()
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data)

    def test_subscribed_course_that_starts_soon_opens_the_course_page(self):
        CourseEvent.objects.create(course=self.course, event=self.event)
        FeaturedEvent.objects.create(
            event=self.event,
            desktop_image=banner_file(),
            mobile_image=banner_file('mobile.jpg', (1200, 500)),
            is_active=False,
        )
        self._register()
        self.client.force_authenticate(user=self.member)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['event_id'], self.event.id)
        self.assertEqual(response.data['title'], self.event.title)
        self.assertEqual(response.data['path'], '/cursos/real-historia-bitcoin')
        self.assertTrue(response.data['has_course_page'])
        self.assertTrue(response.data['starts_soon'])
        self.assertIn('_desktop_', response.data['desktop_image'])
        self.assertIn('_mobile_', response.data['mobile_image'])

    def test_registration_without_a_course_page_opens_the_event(self):
        self._register()
        self.client.force_authenticate(user=self.member)

        response = self.client.get(self.url)

        self.assertEqual(response.data['path'], f'/events/{self.event.id}')
        self.assertFalse(response.data['has_course_page'])
        self.assertTrue(response.data['starts_soon'])
        self.assertIsNone(response.data['desktop_image'])
        self.assertIsNone(response.data['mobile_image'])

    def test_a_later_course_is_not_called_starting_soon(self):
        later = self._upcoming(title='Curso lejano', date_start=self.now + timedelta(days=20))
        CourseEvent.objects.create(course=self.course, event=later)
        self._register(event=later)
        self.client.force_authenticate(user=self.member)

        response = self.client.get(self.url)

        self.assertEqual(response.data['event_id'], later.id)
        self.assertEqual(response.data['path'], '/cursos/real-historia-bitcoin')
        self.assertTrue(response.data['has_course_page'])
        self.assertFalse(response.data['starts_soon'])

    def test_starting_soon_wins_over_a_later_course(self):
        later = self._upcoming(title='Curso lejano')
        CourseEvent.objects.create(course=self.course, event=later)
        self._register()
        self._register(event=later)
        self.client.force_authenticate(user=self.member)

        response = self.client.get(self.url)

        self.assertEqual(response.data['event_id'], self.event.id)
        self.assertTrue(response.data['starts_soon'])
        self.assertFalse(response.data['has_course_page'])

    def test_a_course_wins_over_a_later_event_without_a_page(self):
        course_event = self._upcoming(title='Curso', date_start=self.now + timedelta(days=12))
        plain = self._upcoming(title='Charla', date_start=self.now + timedelta(days=18))
        CourseEvent.objects.create(course=self.course, event=course_event)
        self._register(event=course_event)
        self._register(event=plain)
        self.client.force_authenticate(user=self.member)

        response = self.client.get(self.url)

        self.assertEqual(response.data['event_id'], course_event.id)
        self.assertEqual(response.data['path'], '/cursos/real-historia-bitcoin')

    def test_in_progress_course_still_opens_its_page(self):
        CourseEvent.objects.create(course=self.course, event=self.event)
        self._register()
        self.event.date_start = self.now - timedelta(days=1)
        self.event.date_end = self.now + timedelta(days=10)
        self.event.save()
        self.client.force_authenticate(user=self.member)

        response = self.client.get(self.url)

        self.assertEqual(response.data['event_id'], self.event.id)
        self.assertEqual(response.data['path'], '/cursos/real-historia-bitcoin')
        self.assertFalse(response.data['starts_soon'])

    def test_ended_cancelled_and_other_users_get_no_banner(self):
        self._register()
        self.client.force_authenticate(user=self.member)
        self.assertEqual(self.client.get(self.url).data['event_id'], self.event.id)

        registration = self.member.event_registrations.get(event=self.event)
        registration.registration_status = 'CANCELLED'
        registration.save()
        self.assertIsNone(self.client.get(self.url).data)

        registration.registration_status = 'REGISTERED'
        registration.save()
        self.event.date_start = self.now - timedelta(days=4)
        self.event.date_end = self.now - timedelta(days=1)
        self.event.save()
        self.assertIsNone(self.client.get(self.url).data)

        self.event.date_start = self.now + timedelta(days=2)
        self.event.date_end = self.now + timedelta(days=3)
        self.event.save()
        self.client.force_authenticate(user=UserFactory())
        self.assertIsNone(self.client.get(self.url).data)

    def test_a_start_eight_days_away_is_not_soon(self):
        later = self._upcoming(date_start=self.now + timedelta(days=8))
        self._register(event=later)
        self.client.force_authenticate(user=self.member)

        response = self.client.get(self.url)

        self.assertEqual(response.data['event_id'], later.id)
        self.assertFalse(response.data['starts_soon'])
