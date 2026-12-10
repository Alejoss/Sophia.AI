from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from content.models import Collection, Content, ContentProfile, Library

TINY_GIF = (
    b'GIF89a\x01\x00\x01\x00\x80\x00\x00\xff\xff\xff\x00\x00\x00'
    b'!\xf9\x04\x01\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01'
    b'\x00\x00\x02\x02D\x01\x00;'
)


@override_settings(VINCENT_API_KEY='vincent-general-key', TRANSCRIPT_INGEST_API_KEY='legacy-ingest-key')
class VincentContentProfileUpdateAPITests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username='alejandro',
            email='alejandro@example.com',
            password='testpass123',
        )
        self.reader = User.objects.create_user(
            username='reader',
            email='reader@example.com',
            password='testpass123',
        )
        library = Library.objects.create(user=self.owner, name='Biblioteca')
        self.collection = Collection.objects.create(
            library=library,
            name='Investigacion',
            is_public=True,
        )
        self.content = Content.objects.create(
            uploaded_by=self.owner,
            media_type='TEXT',
            original_title='Titulo fuente',
            original_author='Autor fuente',
        )
        self.profile = ContentProfile.objects.create(
            content=self.content,
            user=self.owner,
            collection=self.collection,
            title='Titulo en la coleccion',
            author='Autor en la coleccion',
            personal_note='Nota vieja',
        )
        ContentProfile.objects.create(
            content=self.content,
            user=self.reader,
            title='Copia',
        )
        self.url = reverse('content:vincent-content-profile-update', args=[self.profile.id])
        self.auth = {'HTTP_X_VINCENT_KEY': 'vincent-general-key'}

    def test_requires_vincent_key(self):
        response = self.client.patch(self.url, {'title': 'Nuevo'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.profile.refresh_from_db()
        self.assertEqual(self.profile.title, 'Titulo en la coleccion')

    def test_legacy_ingest_key_is_rejected_when_general_key_is_set(self):
        response = self.client.patch(
            self.url,
            {'title': 'Nuevo'},
            format='json',
            HTTP_X_TRANSCRIPT_INGEST_KEY='legacy-ingest-key',
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_unknown_profile_is_404(self):
        response = self.client.patch(
            reverse('content:vincent-content-profile-update', args=[999999]),
            {'title': 'Nuevo'},
            format='json',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_updates_profile_details_and_shared_authored_on(self):
        response = self.client.patch(
            self.url,
            {
                'title': 'La rebelion de Atlas',
                'author': 'Ayn Rand',
                'personal_note': 'Edicion de 1957',
                'original_title': 'Atlas Shrugged',
                'original_author': 'Ayn Rand',
                'authored_on': '1957-10-10',
                'media_type': 'VIDEO',
            },
            format='json',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['title'], 'La rebelion de Atlas')
        self.assertEqual(response.data['author'], 'Ayn Rand')
        self.assertEqual(response.data['personal_note'], 'Edicion de 1957')
        self.assertEqual(response.data['content']['authored_on'], '1957-10-10')
        self.assertEqual(response.data['content']['original_title'], 'Atlas Shrugged')
        self.assertEqual(response.data['content']['id'], self.content.id)
        self.profile.refresh_from_db()
        self.content.refresh_from_db()
        self.assertEqual(self.profile.title, 'La rebelion de Atlas')
        self.assertEqual(self.content.authored_on.isoformat(), '1957-10-10')
        self.assertEqual(self.content.original_author, 'Ayn Rand')
        self.assertEqual(self.content.media_type, 'TEXT')

    def test_sets_shared_duration_in_milliseconds(self):
        response = self.client.patch(
            self.url,
            {'duration_ms': 1_259_000},
            format='json',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['content']['duration_ms'], 1_259_000)
        self.assertEqual(response.data['content']['id'], self.content.id)
        self.content.refresh_from_db()
        self.profile.refresh_from_db()
        self.assertEqual(self.content.duration_ms, 1_259_000)
        self.assertEqual(self.profile.title, 'Titulo en la coleccion')

    def test_duration_ms_accepts_a_digit_string(self):
        response = self.client.patch(
            self.url,
            {'duration_ms': '90000'},
            format='json',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.content.refresh_from_db()
        self.assertEqual(self.content.duration_ms, 90_000)

    def test_blank_duration_clears_it(self):
        self.content.duration_ms = 90_000
        self.content.save(update_fields=['duration_ms'])
        response = self.client.patch(
            self.url,
            {'duration_ms': None},
            format='json',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data['content']['duration_ms'])
        self.content.refresh_from_db()
        self.assertIsNone(self.content.duration_ms)

    def test_invalid_duration_changes_nothing(self):
        self.content.duration_ms = 90_000
        self.content.save(update_fields=['duration_ms'])
        for bad in (12.5, -1, '20:59', True):
            response = self.client.patch(
                self.url,
                {'duration_ms': bad, 'title': 'No deberia guardarse'},
                format='json',
                **self.auth,
            )
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, bad)
            self.assertIn('duration_ms', response.data)
        self.profile.refresh_from_db()
        self.content.refresh_from_db()
        self.assertEqual(self.profile.title, 'Titulo en la coleccion')
        self.assertEqual(self.content.duration_ms, 90_000)

    def test_blank_authored_on_clears_the_date(self):
        self.content.authored_on = '1957-10-10'
        self.content.save(update_fields=['authored_on'])
        response = self.client.patch(
            self.url,
            {'authored_on': None},
            format='json',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data['content']['authored_on'])
        self.content.refresh_from_db()
        self.assertIsNone(self.content.authored_on)

    def test_invalid_authored_on_changes_nothing(self):
        response = self.client.patch(
            self.url,
            {'authored_on': '10-10-1957', 'title': 'No deberia guardarse'},
            format='json',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('authored_on', response.data)
        self.profile.refresh_from_db()
        self.content.refresh_from_db()
        self.assertEqual(self.profile.title, 'Titulo en la coleccion')
        self.assertIsNone(self.content.authored_on)

    def test_empty_body_is_rejected(self):
        response = self.client.patch(self.url, {'media_type': 'VIDEO'}, format='json', **self.auth)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.content.refresh_from_db()
        self.assertEqual(self.content.media_type, 'TEXT')

    def test_hiding_without_producer_is_forbidden(self):
        response = self.client.patch(
            self.url,
            {'is_visible': False, 'title': 'Sigue igual'},
            format='json',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.profile.refresh_from_db()
        self.assertTrue(self.profile.is_visible)
        self.assertEqual(self.profile.title, 'Titulo en la coleccion')

    def test_thumbnail_upload_and_clear(self):
        upload = SimpleUploadedFile('cover.gif', TINY_GIF, content_type='image/gif')
        response = self.client.patch(
            self.url,
            {'thumbnail': upload, 'author': 'Con portada'},
            format='multipart',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.profile.refresh_from_db()
        self.assertTrue(self.profile.thumbnail)
        self.assertEqual(self.profile.author, 'Con portada')
        self.assertTrue(response.data['thumbnail'])

        cleared = self.client.patch(
            self.url,
            {'thumbnail': None},
            format='json',
            **self.auth,
        )
        self.assertEqual(cleared.status_code, status.HTTP_200_OK, cleared.data)
        self.profile.refresh_from_db()
        self.assertFalse(self.profile.thumbnail)

    def test_thumbnail_over_3mb_is_rejected(self):
        upload = SimpleUploadedFile(
            'huge.gif',
            b'x' * (3 * 1024 * 1024 + 1),
            content_type='image/gif',
        )
        response = self.client.patch(
            self.url,
            {'thumbnail': upload},
            format='multipart',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.profile.refresh_from_db()
        self.assertFalse(self.profile.thumbnail)
