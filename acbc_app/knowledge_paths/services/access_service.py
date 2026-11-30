"""Access control for paid knowledge paths."""

from knowledge_paths.models import KnowledgePath, KnowledgePathPurchase


def resolve_course_for_path(knowledge_path: KnowledgePath, user, course_code):
    """Course linked to this path, when the user may enter that course."""
    if not course_code or user is None or not getattr(user, 'is_authenticated', False):
        return None
    from payments.models import Course

    course = Course.objects.filter(code=course_code, knowledge_path=knowledge_path).first()
    if course is None or not course.user_can_enter(user):
        return None
    return course


def user_has_path_access(
    user,
    knowledge_path: KnowledgePath,
    book_club=None,
    wallet_address=None,
    course=None,
) -> bool:
    """
    Whether the user may enter nodes of this path.

    Free paths are open. Authors always have access. Book-club members accessing
    via club context, and students of a course linked to this path, bypass the
    paywall. Otherwise a PAID KnowledgePathPurchase is required.

    A crowdfunded investigation does not change this. Linking an investigation
    to a path does not turn the pledge receipt into a pass.
    """
    if not knowledge_path.is_paid_path:
        return True

    if user is None or not getattr(user, 'is_authenticated', False):
        return False

    if knowledge_path.author_id == user.id:
        return True

    if book_club is not None:
        if book_club.user_can_manage(user) or book_club.user_is_member(user):
            return True

    if (
        course is not None
        and course.knowledge_path_id == knowledge_path.id
        and course.user_can_enter(user)
    ):
        return True

    return KnowledgePathPurchase.objects.filter(
        user=user,
        knowledge_path=knowledge_path,
        payment_status='PAID',
    ).exists()


def get_user_purchase(user, knowledge_path: KnowledgePath):
    if user is None or not getattr(user, 'is_authenticated', False):
        return None
    return (
        KnowledgePathPurchase.objects.filter(user=user, knowledge_path=knowledge_path)
        .order_by('-created_at')
        .first()
    )


def resolve_request_path_access(user, knowledge_path: KnowledgePath, request=None):
    """
    Resolve book-club context from the request (optional ``club`` query param)
    and return whether the user may access the paid path.
    """
    book_club = None
    course = None
    if request is not None:
        from book_clubs.services import resolve_book_club_context

        params = getattr(request, 'query_params', None)
        if params is None:
            params = getattr(request, 'GET', {})
        book_club = resolve_book_club_context(
            knowledge_path,
            user,
            params.get('club'),
        )
        course = resolve_course_for_path(knowledge_path, user, params.get('course'))
    return (
        user_has_path_access(
            user,
            knowledge_path,
            book_club=book_club,
            wallet_address=wallet_from_request(request),
            course=course,
        ),
        book_club,
    )


def wallet_from_request(request) -> str | None:
    if request is None:
        return None
    params = getattr(request, 'query_params', None)
    if params is None:
        params = getattr(request, 'GET', None)
    if params is None:
        return None
    return params.get('wallet')


def funding_visibility_error(knowledge_path: KnowledgePath) -> str | None:
    """A linked investigation does not decide when the path can be published."""
    del knowledge_path
    return None
