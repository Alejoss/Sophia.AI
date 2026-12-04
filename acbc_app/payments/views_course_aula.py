"""Student hub for a course. Same shape as a reading club, without Telegram."""

from collections import defaultdict

from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status
from rest_framework.views import APIView

from book_clubs.forum import (
    create_question_response,
    list_questions_response,
    question_detail_data,
    update_question_response,
)
from book_clubs.models import DiscussionQuestion, DiscussionQuestionStatus
from content.utils import build_media_url
from knowledge_paths.services.node_user_activity_service import get_knowledge_path_progress
from knowledge_paths.services.optional_content import serialize_path_optional_missions
from payments.models import Course, CourseEvent
from profiles.models import UserNodeCompletion


def _media_url(request, field):
    return build_media_url(field, request)


def _course_or_404(code):
    return get_object_or_404(
        Course.objects.select_related('knowledge_path', 'topic'),
        code=code,
    )


def _require_entry(course, user):
    if course.user_can_enter(user):
        return None
    return Response(
        {
            'detail': 'Inscríbete para entrar al curso.',
            'code': 'enrollment_required',
        },
        status=status.HTTP_403_FORBIDDEN,
    )


def _event_payload(link, request):
    event = link.event
    return {
        'id': link.id,
        'event_id': event.id,
        'title': event.title,
        'description': event.description,
        'date_start': event.date_start,
        'date_end': event.date_end,
        'date_start_has_time': event.date_start_has_time,
        'date_end_has_time': event.date_end_has_time,
        'is_visible': event.is_visible,
        'image': _media_url(request, event.image),
    }


def _upcoming_events(course):
    now = timezone.now()
    today = now.date()
    upcoming = (
        Q(event__date_start__isnull=True)
        | Q(event__date_start_has_time=False, event__date_start__date__gte=today)
        | Q(event__date_start_has_time=True, event__date_start__gte=now)
    )
    return (
        CourseEvent.objects.filter(course=course, event__deleted=False)
        .filter(upcoming)
        .select_related('event')
        .order_by('event__date_start', 'created_at')
    )


class CourseAulaView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, course_code):
        course = _course_or_404(course_code)
        denied = _require_entry(course, request.user)
        if denied:
            return denied

        progress = {
            'completed_nodes': 0,
            'total_nodes': course.knowledge_path.nodes.count() if course.knowledge_path_id else 0,
            'percentage': 0,
            'is_completed': False,
            'nodes_progress': [],
        }
        next_mission = None
        if course.knowledge_path_id:
            raw = get_knowledge_path_progress(
                request.user,
                course.knowledge_path,
                course=course,
            )
            nodes_by_id = {node.id: node for node in course.knowledge_path.nodes.all()}
            progress = {
                'completed_nodes': raw['completed_nodes'],
                'total_nodes': raw['total_nodes'],
                'percentage': raw['completion_percentage'],
                'is_completed': raw['is_completed'],
                'nodes_progress': raw['nodes_progress'],
            }
            for node_data in raw['nodes_progress']:
                if node_data.get('is_completed'):
                    continue
                node = nodes_by_id.get(node_data['node_id'])
                next_mission = {
                    'node_id': node_data['node_id'],
                    'title': node_data['title'],
                    'order': node_data['order'],
                    'path_id': course.knowledge_path_id,
                    'description': (node.description or '') if node else '',
                    'locked': not node_data.get('is_available', False),
                }
                break

        links = list(
            CourseEvent.objects.filter(course=course, event__deleted=False)
            .select_related('event')
            .order_by('event__date_start', 'created_at')
        )
        upcoming = _upcoming_events(course).first()
        member_count = course.purchases.filter(payment_status='PAID', user__isnull=False).count()

        return Response({
            'course': {
                'code': course.code,
                'title': course.title,
                'description': course.display_description(),
                'cover_image': _media_url(request, course.cover_image),
                'starts_at': course.starts_at,
                'ends_at': course.ends_at,
                'status': course.status,
                'knowledge_path': course.knowledge_path_id,
                'knowledge_path_title': course.knowledge_path.title if course.knowledge_path_id else None,
                'topic': course.topic_id,
                'topic_title': course.topic.title if course.topic_id else None,
            },
            'is_enrolled': course.user_is_enrolled(request.user),
            'is_staff': bool(request.user.is_staff or request.user.is_superuser),
            'can_participate': True,
            'has_started': course.has_started(),
            'progress': progress,
            'next_mission': next_mission,
            'optional_missions': serialize_path_optional_missions(
                course.knowledge_path,
                request.user,
            ),
            'next_event': _event_payload(upcoming, request) if upcoming else None,
            'events': [_event_payload(link, request) for link in links],
            'quick_links': {
                'knowledge_path_id': course.knowledge_path_id,
                'topic_id': course.topic_id,
            },
            'member_count': member_count,
        })


def _mission_counts_by_user(course, user_ids):
    """Completed course missions for each enrolled user.

    A mission is a node on the course knowledge path. Optional content is not counted.
    """
    completed = defaultdict(int)
    if not course.knowledge_path_id or not user_ids:
        return 0, completed
    node_ids = list(course.knowledge_path.nodes.values_list('id', flat=True))
    total = len(node_ids)
    if not node_ids:
        return 0, completed
    rows = (
        UserNodeCompletion.objects.filter(
            user_id__in=user_ids,
            knowledge_path_id=course.knowledge_path_id,
            node_id__in=node_ids,
            is_completed=True,
        )
        .values('user_id')
        .annotate(completed=Count('id'))
    )
    for row in rows:
        completed[row['user_id']] = row['completed']
    return total, completed


class CourseAulaMembersView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, course_code):
        course = _course_or_404(course_code)
        denied = _require_entry(course, request.user)
        if denied:
            return denied
        purchases = list(
            course.purchases.filter(payment_status='PAID', user__isnull=False)
            .select_related('user', 'user__profile')
            .order_by('created_at')
        )
        total_missions, completed_by_user = _mission_counts_by_user(
            course,
            [purchase.user_id for purchase in purchases],
        )
        members = []
        for purchase in purchases:
            user = purchase.user
            profile = getattr(user, 'profile', None)
            members.append({
                'id': user.id,
                'username': user.username,
                'description': (profile.profile_description or '') if profile else '',
                'missions_completed': completed_by_user.get(user.id, 0),
                'missions_total': total_missions,
            })
        return Response(members)


def _question_or_404(course, pk):
    question = get_object_or_404(
        DiscussionQuestion.objects.select_related(
            'node',
            'event',
            'book_club',
            'book_club__knowledge_path',
            'course',
            'course__knowledge_path',
        ),
        pk=pk,
        course=course,
    )
    if question.apply_schedule():
        question.save(update_fields=['status', 'updated_at'])
    return question


class CourseDiscussionQuestionListCreateView(APIView):
    """Same forum as a reading club, scoped to this course."""

    permission_classes = [IsAuthenticated]

    def get(self, request, course_code):
        course = _course_or_404(course_code)
        denied = _require_entry(course, request.user)
        if denied:
            return denied
        return list_questions_response(
            request,
            course=course,
            can_manage=course.user_can_manage(request.user),
        )

    def post(self, request, course_code):
        course = _course_or_404(course_code)
        denied = _require_entry(course, request.user)
        if denied:
            return denied
        if not course.user_can_manage(request.user):
            return Response({'detail': 'Forbidden.'}, status=status.HTTP_403_FORBIDDEN)
        return create_question_response(request, course=course)


class CourseDiscussionQuestionDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, course_code, pk):
        course = _course_or_404(course_code)
        denied = _require_entry(course, request.user)
        if denied:
            return denied
        question = _question_or_404(course, pk)
        can_manage = course.user_can_manage(request.user)
        if question.status == DiscussionQuestionStatus.DRAFT and not can_manage:
            return Response({'detail': 'Not found.'}, status=status.HTTP_404_NOT_FOUND)
        return Response(question_detail_data(
            request,
            question,
            can_manage=can_manage,
            user=request.user,
        ))

    def patch(self, request, course_code, pk):
        course = _course_or_404(course_code)
        denied = _require_entry(course, request.user)
        if denied:
            return denied
        if not course.user_can_manage(request.user):
            return Response({'detail': 'Forbidden.'}, status=status.HTTP_403_FORBIDDEN)
        question = _question_or_404(course, pk)
        return update_question_response(request, question, course=course)

    def delete(self, request, course_code, pk):
        course = _course_or_404(course_code)
        denied = _require_entry(course, request.user)
        if denied:
            return denied
        if not course.user_can_manage(request.user):
            return Response({'detail': 'Forbidden.'}, status=status.HTTP_403_FORBIDDEN)
        question = _question_or_404(course, pk)
        question.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
