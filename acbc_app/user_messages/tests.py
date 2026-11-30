from django.contrib.auth.models import User
from rest_framework.test import APITestCase

from user_messages.models import Message, MessageThread


class ThreadListQueryTests(APITestCase):
    def setUp(self):
        self.buyer = User.objects.create_user(username='buyer', password='secret')
        self.operator = User.objects.create_user(username='soporte', password='secret')
        self.other = User.objects.create_user(username='quiet', password='secret')
        self.client.force_authenticate(self.buyer)

    def test_several_messages_do_not_duplicate_the_thread(self):
        thread = MessageThread.get_or_create_thread(self.buyer, self.operator)
        MessageThread.get_or_create_thread(self.buyer, self.other)
        Message.objects.create(thread=thread, sender=self.buyer, text='hola')
        Message.objects.create(thread=thread, sender=self.operator, text='respuesta')

        response = self.client.get('/api/messages/threads/')

        self.assertEqual(response.status_code, 200)
        results = response.data['results']
        ids = [row['id'] for row in results]
        self.assertEqual(len(ids), 2)
        self.assertEqual(ids.count(thread.id), 1)
        self.assertEqual(ids[0], thread.id)
        self.assertEqual(results[0]['last_message']['text'], 'respuesta')
