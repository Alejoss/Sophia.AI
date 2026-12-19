from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APITestCase
from rest_framework import status
from django.contrib.auth.models import User
from knowledge_paths.models import KnowledgePath, Node, NodeOptionalContent
from content.models import Content, ContentProfile
from profiles.models import UserNodeCompletion
from django.utils import timezone

class KnowledgePathModelTests(TestCase):
    """Test suite for KnowledgePath model"""
    
    def setUp(self):
        """Set up test data"""
        self.user = User.objects.create_user(
            username='testuser',
            email='test@example.com',
            password='testpass123'
        )
        self.knowledge_path = KnowledgePath.objects.create(
            title='Test Path',
            description='Test Description',
            author=self.user
        )

    def test_knowledge_path_creation(self):
        """Test knowledge path creation and basic attributes"""
        self.assertEqual(self.knowledge_path.title, 'Test Path')
        self.assertEqual(self.knowledge_path.description, 'Test Description')
        self.assertEqual(self.knowledge_path.author, self.user)
        self.assertIsNotNone(self.knowledge_path.created_at)
        self.assertIsNotNone(self.knowledge_path.updated_at)

    def test_knowledge_path_str(self):
        """Test string representation of knowledge path"""
        self.assertEqual(str(self.knowledge_path), 'Test Path')

class NodeModelTests(TestCase):
    """Test suite for Node model"""
    
    def setUp(self):
        """Set up test data"""
        self.user = User.objects.create_user(
            username='testuser',
            email='test@example.com',
            password='testpass123'
        )
        self.knowledge_path = KnowledgePath.objects.create(
            title='Test Path',
            description='Test Description',
            author=self.user
        )
        self.content = Content.objects.create(
            original_title='Test Content',
            media_type='video',
            uploaded_by=self.user
        )
        self.content_profile = ContentProfile.objects.create(
            content=self.content,
            title='Test Content Profile',
            user=self.user
        )
        self.node = Node.objects.create(
            knowledge_path=self.knowledge_path,
            content_profile=self.content_profile,
            title='Test Node',
            description='Test Node Description',
            order=1,
            media_type='video'
        )

    def test_node_creation(self):
        """Test node creation and basic attributes"""
        self.assertEqual(self.node.title, 'Test Node')
        self.assertEqual(self.node.description, 'Test Node Description')
        self.assertEqual(self.node.order, 1)
        self.assertEqual(self.node.media_type, 'video')
        self.assertEqual(self.node.knowledge_path, self.knowledge_path)
        self.assertEqual(self.node.content_profile, self.content_profile)

    def test_node_str(self):
        """Test string representation of node"""
        self.assertEqual(str(self.node), 'Test Node (video)')

class KnowledgePathAPITests(APITestCase):
    """Test suite for KnowledgePath API endpoints"""
    
    def setUp(self):
        """Set up test data"""
        self.user = User.objects.create_user(
            username='testuser',
            email='test@example.com',
            password='testpass123'
        )
        self.client.force_authenticate(user=self.user)
        self.knowledge_path = KnowledgePath.objects.create(
            title='Test Path',
            description='Test Description',
            author=self.user,
            is_visible=True
        )

    def test_create_knowledge_path(self):
        """Test creating a new knowledge path via API"""
        url = reverse('knowledge_paths:knowledge-path-create')
        data = {
            'title': 'New Path',
            'description': 'New Description'
        }
        response = self.client.post(url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(KnowledgePath.objects.count(), 2)
        self.assertEqual(response.data['title'], 'New Path')

    def test_list_knowledge_paths(self):
        """Test listing all knowledge paths via API"""
        url = reverse('knowledge_paths:knowledge-path-list')
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        # Check that our test knowledge path is in the results
        self.assertTrue(any(path['id'] == self.knowledge_path.id for path in response.data['results']))
        # Verify pagination structure
        self.assertIn('count', response.data)
        self.assertIn('next', response.data)
        self.assertIn('previous', response.data)
        self.assertIn('results', response.data)

    def test_get_knowledge_path_detail(self):
        """Test retrieving a specific knowledge path via API"""
        url = reverse('knowledge_paths:knowledge-path-detail', args=[self.knowledge_path.id])
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['title'], 'Test Path')

    def test_update_knowledge_path(self):
        """Test updating a knowledge path via API"""
        url = reverse('knowledge_paths:knowledge-path-detail', args=[self.knowledge_path.id])
        data = {
            'title': 'Updated Path',
            'description': 'Updated Description'
        }
        response = self.client.put(url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.knowledge_path.refresh_from_db()
        self.assertEqual(self.knowledge_path.title, 'Updated Path')

class NodeAPITests(APITestCase):
    """Test suite for Node API endpoints"""
    
    def setUp(self):
        """Set up test data"""
        self.user = User.objects.create_user(
            username='testuser',
            email='test@example.com',
            password='testpass123'
        )
        self.client.force_authenticate(user=self.user)
        self.knowledge_path = KnowledgePath.objects.create(
            title='Test Path',
            description='Test Description',
            author=self.user,
            is_visible=True
        )
        self.content = Content.objects.create(
            original_title='Test Content',
            media_type='video',
            uploaded_by=self.user
        )
        self.content_profile = ContentProfile.objects.create(
            content=self.content,
            title='Test Content Profile',
            user=self.user
        )

    def test_create_node(self):
        """Test creating a new node via API"""
        url = reverse('knowledge_paths:node-create', args=[self.knowledge_path.id])
        data = {
            'content_profile_id': self.content_profile.id,
            'title': 'New Node',
            'description': 'New Node Description'
        }
        response = self.client.post(url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Node.objects.count(), 1)
        self.assertEqual(response.data['title'], 'New Node')

    def test_other_user_cannot_create_node(self):
        intruder = User.objects.create_user(
            username='intruder',
            email='intruder@example.com',
            password='testpass123',
        )
        self.client.force_authenticate(user=intruder)
        url = reverse('knowledge_paths:node-create', args=[self.knowledge_path.id])
        response = self.client.post(url, {
            'content_profile_id': self.content_profile.id,
            'title': 'Stolen node',
        }, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Node.objects.count(), 0)

    def test_node_completion(self):
        """Test marking a node as completed"""
        node = Node.objects.create(
            knowledge_path=self.knowledge_path,
            content_profile=self.content_profile,
            title='Test Node',
            order=1
        )
        url = reverse('knowledge_paths:node-detail', args=[self.knowledge_path.id, node.id])
        response = self.client.post(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        
        completion = UserNodeCompletion.objects.filter(
            user=self.user,
            node=node
        ).first()
        self.assertIsNotNone(completion)
        self.assertIsNotNone(completion.completed_at)

    def test_create_node_stores_estimated_minutes(self):
        url = reverse('knowledge_paths:node-create', args=[self.knowledge_path.id])
        response = self.client.post(url, {
            'content_profile_id': self.content_profile.id,
            'title': 'Timed node',
            'estimated_minutes': 45,
        }, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['estimated_minutes'], 45)
        self.assertEqual(Node.objects.get().estimated_minutes, 45)

    def test_create_node_rejects_invalid_estimated_minutes(self):
        url = reverse('knowledge_paths:node-create', args=[self.knowledge_path.id])
        response = self.client.post(url, {
            'content_profile_id': self.content_profile.id,
            'title': 'Bad estimate',
            'estimated_minutes': 0,
        }, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('estimated_minutes', response.data)
        self.assertEqual(Node.objects.count(), 0)

    def test_update_node_estimated_minutes_and_path_total(self):
        node = Node.objects.create(
            knowledge_path=self.knowledge_path,
            content_profile=self.content_profile,
            title='Test Node',
            media_type='VIDEO',
            order=1,
            estimated_minutes=20,
        )
        second_content = Content.objects.create(
            original_title='Second Content',
            media_type='text',
            uploaded_by=self.user,
        )
        second_profile = ContentProfile.objects.create(
            content=second_content,
            title='Second profile',
            user=self.user,
        )
        Node.objects.create(
            knowledge_path=self.knowledge_path,
            content_profile=second_profile,
            title='Second node',
            media_type='TEXT',
            order=2,
            estimated_minutes=40,
        )

        url = reverse('knowledge_paths:node-detail', args=[self.knowledge_path.id, node.id])
        response = self.client.put(url, {'estimated_minutes': 30}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['estimated_minutes'], 30)

        detail = self.client.get(
            reverse('knowledge_paths:knowledge-path-detail', args=[self.knowledge_path.id])
        )
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data['estimated_minutes'], 70)
        self.assertTrue(detail.data['estimated_minutes_complete'])

        clear = self.client.put(url, {'estimated_minutes': None}, format='json')
        self.assertEqual(clear.status_code, status.HTTP_200_OK)
        self.assertIsNone(clear.data['estimated_minutes'])

        partial = self.client.get(
            reverse('knowledge_paths:knowledge-path-detail', args=[self.knowledge_path.id])
        )
        self.assertEqual(partial.data['estimated_minutes'], 40)
        self.assertFalse(partial.data['estimated_minutes_complete'])


class KnowledgePathDurationListTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='author',
            email='author@example.com',
            password='testpass123',
        )
        self.path = KnowledgePath.objects.create(
            title='Timed path',
            description='Has estimates',
            author=self.user,
            is_visible=True,
        )
        Node.objects.create(
            knowledge_path=self.path,
            title='One',
            media_type='TEXT',
            order=1,
            estimated_minutes=15,
        )
        Node.objects.create(
            knowledge_path=self.path,
            title='Two',
            media_type='TEXT',
            order=2,
            estimated_minutes=25,
        )

    def test_list_includes_path_estimated_minutes(self):
        response = self.client.get(reverse('knowledge_paths:knowledge-path-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        match = next(item for item in response.data['results'] if item['id'] == self.path.id)
        self.assertEqual(match['estimated_minutes'], 40)
        self.assertTrue(match['estimated_minutes_complete'])


class KnowledgePathDetailNodeOrderTests(APITestCase):
    """GET /api/knowledge_paths/<id>/ must list nodes by stored order.

    The detail view annotates optional-content counts. That GROUP BY drops
    Node.Meta.ordering, so the queryset needs an explicit order_by('order').
    """

    def setUp(self):
        self.user = User.objects.create_user(
            username='author',
            email='author@example.com',
            password='testpass123',
        )
        self.client.force_authenticate(user=self.user)
        self.path = KnowledgePath.objects.create(
            title='Ordered path',
            description='Nodes inserted out of chapter order',
            author=self.user,
            is_visible=True,
        )
        # Insertion order is Rituales, Wuhan, Datos. Saved chapter order is
        # Datos, Wuhan, Rituales.
        self.rituales = Node.objects.create(
            knowledge_path=self.path,
            title='Rituales',
            media_type='TEXT',
            order=3,
        )
        self.wuhan = Node.objects.create(
            knowledge_path=self.path,
            title='Wuhan',
            media_type='TEXT',
            order=2,
        )
        self.datos = Node.objects.create(
            knowledge_path=self.path,
            title='Datos',
            media_type='TEXT',
            order=1,
        )
        NodeOptionalContent.objects.create(
            node=self.datos,
            kind=NodeOptionalContent.KIND_EXTERNAL,
            url='https://example.com/datos',
            title='Datos extra',
            order=1,
        )
        NodeOptionalContent.objects.create(
            node=self.wuhan,
            kind=NodeOptionalContent.KIND_EXTERNAL,
            url='https://example.com/wuhan-a',
            title='Wuhan extra A',
            order=1,
        )
        NodeOptionalContent.objects.create(
            node=self.wuhan,
            kind=NodeOptionalContent.KIND_EXTERNAL,
            url='https://example.com/wuhan-b',
            title='Wuhan extra B',
            order=2,
        )

    def test_detail_returns_nodes_by_order_with_optional_content_counts(self):
        url = reverse('knowledge_paths:knowledge-path-detail', args=[self.path.id])
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        titles = [node['title'] for node in response.data['nodes']]
        orders = [node['order'] for node in response.data['nodes']]
        counts = [node['optional_content_count'] for node in response.data['nodes']]
        self.assertEqual(titles, ['Datos', 'Wuhan', 'Rituales'])
        self.assertEqual(orders, [1, 2, 3])
        self.assertEqual(counts, [1, 2, 0])
