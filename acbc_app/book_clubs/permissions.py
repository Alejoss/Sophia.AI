from django.contrib.contenttypes.models import ContentType

from book_clubs.models import DiscussionNodeAccess, DiscussionQuestion
from comments.models import Comment
from profiles.models import UserNodeCompletion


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


def describe_node_gate(question, user):
    """Progress toward the mission gate on one forum question.

    Returns None when the question is open to every participant.
    Otherwise ``locked`` is false for staff and for a student who already
    finished the required nodes.

    ``first_n`` counts the first N nodes by ``order`` on the host path
    (mission 1, then 2, …). Completing a later mission does not substitute.
    ``all`` means every node currently on that path. Optional readings are
    not nodes, so they do not count.
    """
    memo_user = getattr(user, 'pk', None)
    memo = getattr(question, '_node_gate_memo', None)
    if memo and memo[0] == memo_user:
        return memo[1]

    access = question.node_access or DiscussionNodeAccess.EVERYONE
    if access == DiscussionNodeAccess.EVERYONE:
        question._node_gate_memo = (memo_user, None)
        return None

    host = question_host(question)
    manager = host_can_manage(host, user)
    path_id = getattr(host, 'knowledge_path_id', None) if host is not None else None
    node_ids = []
    completed = set()
    if path_id:
        path = host.knowledge_path
        node_ids = list(path.nodes.order_by('order', 'id').values_list('id', flat=True))
        if (
            node_ids
            and user
            and getattr(user, 'is_authenticated', False)
        ):
            completed = set(
                UserNodeCompletion.objects.filter(
                    user=user,
                    knowledge_path_id=path_id,
                    node_id__in=node_ids,
                    is_completed=True,
                ).values_list('node_id', flat=True)
            )

    if access == DiscussionNodeAccess.ALL:
        required_ids = node_ids
        required = len(node_ids)
    else:
        required = question.required_completed_nodes or 0
        required_ids = node_ids[:required]

    done = sum(1 for node_id in required_ids if node_id in completed)
    met = required > 0 and len(required_ids) >= required and done >= required
    result = {
        'locked': (not manager) and (not met),
        'completed': done,
        'required': required,
        'total': len(node_ids),
    }
    question._node_gate_memo = (memo_user, result)
    return result


def user_meets_node_requirement(question, user):
    """True when this person may enter the thread under ``node_access``."""
    gate = describe_node_gate(question, user)
    if gate is None:
        return True
    return not gate['locked']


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
    if not user_meets_node_requirement(question, user):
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
    if not user_meets_node_requirement(question, user):
        return False
    return user_has_answered(question, user)
