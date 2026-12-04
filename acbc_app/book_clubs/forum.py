"""One forum for reading clubs and courses.

List, create, update, and detail payloads live here. Host views only decide
who may enter: club membership and guest email, or course enrollment.
"""

from rest_framework import status
from rest_framework.response import Response

from book_clubs.models import DiscussionQuestion, DiscussionQuestionStatus
from book_clubs.permissions import (
    user_can_answer_question,
    user_can_see_answers,
    user_has_answered,
)
from book_clubs.serializers import (
    DiscussionQuestionSerializer,
    DiscussionQuestionWriteSerializer,
)


def _sync_question_schedules(queryset):
    """Persist auto open/close transitions for questions with schedule fields."""
    from django.utils import timezone

    now = timezone.now()
    to_update = []
    for question in queryset:
        if question.apply_schedule(now=now):
            to_update.append(question)
    if to_update:
        DiscussionQuestion.objects.bulk_update(to_update, ['status', 'updated_at'])
    return queryset


def scoped_questions(*, book_club=None, course=None):
    return (
        DiscussionQuestion.objects.filter(book_club=book_club, course=course)
        .select_related(
            'node',
            'event',
            'book_club',
            'book_club__knowledge_path',
            'course',
            'course__knowledge_path',
            'created_by',
        )
        .order_by('order', 'created_at')
    )


def list_questions_response(request, *, book_club=None, course=None, can_manage=False):
    questions = list(scoped_questions(book_club=book_club, course=course))
    _sync_question_schedules(questions)
    questions = list(scoped_questions(book_club=book_club, course=course))
    if not can_manage:
        questions = [
            question for question in questions
            if question.status != DiscussionQuestionStatus.DRAFT
        ]
    return Response(
        DiscussionQuestionSerializer(questions, many=True, context={'request': request}).data
    )


def create_question_response(request, *, book_club=None, course=None):
    serializer = DiscussionQuestionWriteSerializer(
        data=request.data,
        context={'request': request, 'book_club': book_club, 'course': course},
    )
    serializer.is_valid(raise_exception=True)
    question = serializer.save()
    return Response(
        DiscussionQuestionSerializer(question, context={'request': request}).data,
        status=status.HTTP_201_CREATED,
    )


def question_detail_data(request, question, *, can_manage, user):
    data = DiscussionQuestionSerializer(question, context={'request': request}).data
    authenticated = bool(user and getattr(user, 'is_authenticated', False))
    data['can_answer'] = bool(authenticated and user_can_answer_question(question, user))
    data['can_manage'] = bool(can_manage)
    data['has_answered'] = user_has_answered(question, user) if authenticated else False
    data['can_see_answers'] = user_can_see_answers(question, user) if authenticated else False
    return data


def update_question_response(request, question, *, book_club=None, course=None):
    serializer = DiscussionQuestionWriteSerializer(
        question,
        data=request.data,
        partial=True,
        context={
            'request': request,
            'book_club': book_club if book_club is not None else question.book_club,
            'course': course if course is not None else question.course,
        },
    )
    serializer.is_valid(raise_exception=True)
    question = serializer.save()
    return Response(
        DiscussionQuestionSerializer(question, context={'request': request}).data
    )
