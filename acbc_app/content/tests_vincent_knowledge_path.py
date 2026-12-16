"""Tests for the Vincent knowledge-path curriculum edit API."""

from django.contrib.auth.models import User
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from knowledge_paths.models import KnowledgePath, Node


@override_settings(VINCENT_API_KEY='vincent-general-key', TRANSCRIPT_INGEST_API_KEY='legacy-ingest-key')
class VincentKnowledgePathUpdateAPITests(APITestCase):
    def setUp(self):
        self.author = User.objects.create_user(
            username='alejandro',
            email='alejandro@example.com',
            password='testpass123',
        )
        self.path = KnowledgePath.objects.create(
            title='La historia de la pandemia',
            description='Currículo desordenado',
            author=self.author,
            is_visible=True,
        )
        self.rituales = self._node('Leccion 27 - Rituales', order=1, minutes=60)
        self.wuhan = self._node('Leccion 04 - Wuhan', order=2, minutes=60)
        self.guerra = self._node('Leccion 32 - Guerra', order=3, minutes=60)
        self.url = reverse(
            'content:vincent-knowledge-path-update',
            args=[self.path.id],
        )
        self.auth = {'HTTP_X_VINCENT_KEY': 'vincent-general-key'}

    def _node(self, title, *, order, minutes):
        return Node.objects.create(
            knowledge_path=self.path,
            title=title,
            description='Antes',
            media_type='VIDEO',
            order=order,
            estimated_minutes=minutes,
        )

    def _orders(self):
        return list(
            self.path.nodes.order_by('order').values_list('title', 'order', 'estimated_minutes')
        )

    def test_requires_vincent_key(self):
        response = self.client.patch(
            self.url,
            {'title': 'Nuevo título'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.path.refresh_from_db()
        self.assertEqual(self.path.title, 'La historia de la pandemia')

    def test_logged_in_author_without_key_is_rejected(self):
        self.client.force_authenticate(user=self.author)
        response = self.client.patch(
            self.url,
            {'node_ids': [self.wuhan.id, self.rituales.id, self.guerra.id]},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self._orders(),
            [
                ('Leccion 27 - Rituales', 1, 60),
                ('Leccion 04 - Wuhan', 2, 60),
                ('Leccion 32 - Guerra', 3, 60),
            ],
        )

    def test_legacy_ingest_key_is_rejected_when_general_key_is_set(self):
        response = self.client.patch(
            self.url,
            {'title': 'Nuevo título'},
            format='json',
            HTTP_X_TRANSCRIPT_INGEST_KEY='legacy-ingest-key',
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_accepts_bearer_auth(self):
        response = self.client.patch(
            self.url,
            {'description': 'Corregido'},
            format='json',
            HTTP_AUTHORIZATION='Bearer vincent-general-key',
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.path.refresh_from_db()
        self.assertEqual(self.path.description, 'Corregido')

    def test_unknown_path_is_404(self):
        response = self.client.patch(
            reverse('content:vincent-knowledge-path-update', args=[999999]),
            {'title': 'Nuevo'},
            format='json',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_empty_body_is_rejected(self):
        response = self.client.patch(self.url, {}, format='json', **self.auth)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data['error'], 'No hay campos para actualizar.')

    def test_ignored_fields_alone_are_rejected(self):
        response = self.client.patch(
            self.url,
            {'is_visible': False, 'reference_price': 25},
            format='json',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.path.refresh_from_db()
        self.assertTrue(self.path.is_visible)
        self.assertEqual(self.path.reference_price, 0)

    def test_reorders_full_curriculum_and_updates_timings(self):
        response = self.client.patch(
            self.url,
            {
                'node_ids': [self.wuhan.id, self.rituales.id, self.guerra.id],
                'nodes': [
                    {'id': self.wuhan.id, 'estimated_minutes': 45, 'title': 'Leccion 04 - Wuhan'},
                    {'id': self.rituales.id, 'estimated_minutes': None},
                    {'id': str(self.guerra.id), 'description': 'Capítulo de la guerra'},
                ],
            },
            format='json',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [node['title'] for node in response.data['nodes']],
            [
                'Leccion 04 - Wuhan',
                'Leccion 27 - Rituales',
                'Leccion 32 - Guerra',
            ],
        )
        self.assertEqual(
            [node['position'] for node in response.data['nodes']],
            [1, 2, 3],
        )
        self.assertEqual(
            [node['order'] for node in response.data['nodes']],
            [1, 2, 3],
        )
        self.assertEqual(response.data['nodes'][0]['estimated_minutes'], 45)
        self.assertIsNone(response.data['nodes'][1]['estimated_minutes'])
        self.assertEqual(response.data['nodes'][2]['description'], 'Capítulo de la guerra')
        self.assertEqual(
            self._orders(),
            [
                ('Leccion 04 - Wuhan', 1, 45),
                ('Leccion 27 - Rituales', 2, None),
                ('Leccion 32 - Guerra', 3, 60),
            ],
        )
        self.path.refresh_from_db()
        self.assertTrue(self.path.is_visible)
        self.assertEqual(self.path.author_id, self.author.id)

    def test_partial_node_ids_change_nothing(self):
        response = self.client.patch(
            self.url,
            {
                'title': 'No debería guardarse',
                'node_ids': [self.wuhan.id, self.rituales.id],
            },
            format='json',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn(str(self.guerra.id), response.data['node_ids'][0])
        self.path.refresh_from_db()
        self.assertEqual(self.path.title, 'La historia de la pandemia')
        self.assertEqual(
            [title for title, _order, _minutes in self._orders()],
            [
                'Leccion 27 - Rituales',
                'Leccion 04 - Wuhan',
                'Leccion 32 - Guerra',
            ],
        )

    def test_duplicate_or_foreign_node_ids_are_rejected(self):
        other = KnowledgePath.objects.create(
            title='Otro camino',
            author=self.author,
        )
        foreign = Node.objects.create(
            knowledge_path=other,
            title='Ajeno',
            media_type='TEXT',
            order=1,
        )
        duplicate = self.client.patch(
            self.url,
            {'node_ids': [self.rituales.id, self.rituales.id, self.guerra.id]},
            format='json',
            **self.auth,
        )
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)

        foreign_response = self.client.patch(
            self.url,
            {'node_ids': [foreign.id, self.rituales.id, self.wuhan.id]},
            format='json',
            **self.auth,
        )
        self.assertEqual(foreign_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn(str(foreign.id), foreign_response.data['node_ids'][0])
        self.rituales.refresh_from_db()
        self.assertEqual(self.rituales.order, 1)

    def test_order_field_on_a_node_is_rejected(self):
        response = self.client.patch(
            self.url,
            {'nodes': [{'id': self.wuhan.id, 'order': 1, 'estimated_minutes': 10}]},
            format='json',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.wuhan.refresh_from_db()
        self.assertEqual(self.wuhan.order, 2)
        self.assertEqual(self.wuhan.estimated_minutes, 60)

    def test_invalid_timing_changes_nothing(self):
        response = self.client.patch(
            self.url,
            {
                'nodes': [
                    {'id': self.wuhan.id, 'title': 'No guardar', 'estimated_minutes': 0},
                ],
            },
            format='json',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.wuhan.refresh_from_db()
        self.assertEqual(self.wuhan.title, 'Leccion 04 - Wuhan')
        self.assertEqual(self.wuhan.estimated_minutes, 60)

    def test_updates_path_and_one_node_without_reordering(self):
        response = self.client.patch(
            self.url,
            {
                'title': '  La historia de la pandemia  ',
                'description': '',
                'nodes': [
                    {'id': self.rituales.id, 'estimated_minutes': '75'},
                ],
            },
            format='json',
            **self.auth,
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.path.refresh_from_db()
        self.rituales.refresh_from_db()
        self.assertEqual(self.path.title, 'La historia de la pandemia')
        self.assertEqual(self.path.description, '')
        self.assertEqual(self.rituales.estimated_minutes, 75)
        self.assertEqual(
            [title for title, order, _minutes in self._orders()],
            [
                'Leccion 27 - Rituales',
                'Leccion 04 - Wuhan',
                'Leccion 32 - Guerra',
            ],
        )
        self.assertEqual([order for _title, order, _minutes in self._orders()], [1, 2, 3])
