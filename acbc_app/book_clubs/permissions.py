from django.contrib.contenttypes.models import ContentType

from book_clubs.models import DiscussionQuestion
from comments.models import Comment


def question_host(question):
    """The reading club or course this question belongs to."""
    if question.book_club_id:
        return question.book_club
    return question.course


def host_can_manage(host, user):
    if host is None:
        return False
    return host.user_can_manage(user)


def host_can_participate(host, user):
    """Club members and enrolled students can answer. Staff manage without this."""
    if host is None or not user or not getattr(user, 'is_authenticated', False):
        return False
    if hasattr(host, 'user_is_member'):
        return host.user_is_member(user)
    return host.user_is_enrolled(user)


def user_can_view_question(question, user):
    """Participants see open/closed questions. Staff also see drafts."""
    host = question_host(question)
    if host_can_manage(host, user):
        return True
    if not host_can_participate(host, user):
        return False
    return question.status != 'draft'


def user_can_answer_question(question, user):
    host = question_host(question)
    if not host_can_participate(host, user) and not host_can_manage(host, user):
        return False
    question.apply_schedule()
    return question.status == 'open'


def user_has_answered(question, user):
    """True if the user has an active top-level answer on this question."""
    if not user or not user.is_authenticated:
        return False
    ct = ContentType.objects.get_for_model(DiscussionQuestion)
    return Comment.objects.filter(
        content_type=ct,
        object_id=question.id,
        author=user,
        parent=None,
        is_active=True,
    ).exists()


def user_can_see_answers(question, user):
    """
    Post-to-see: participants see others' answers only after posting their own.
    Staff can see without answering.
    Soft-deleting your answer re-locks the thread.
    """
    if not user or not user.is_authenticated:
        return False
    if host_can_manage(question_host(question), user):
        return True
    return user_has_answered(question, user)
