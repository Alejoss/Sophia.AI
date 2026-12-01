"""Optional readings attached to a knowledge-path node.

These items are not required to complete the node or the path. Votes and
comments point at ``NodeOptionalContent``, not at the saved ``Content``.
"""

from django.contrib.contenttypes.models import ContentType
from django.core.exceptions import ValidationError
from django.core.validators import URLValidator
from django.db import transaction

from comments.models import Comment
from content.models import ContentProfile
from knowledge_paths.models import NodeOptionalContent, NodeOptionalContentReview
from knowledge_paths.services.access_service import (
    resolve_course_for_path,
    user_has_path_access,
    wallet_from_request,
)
from votes.models import Vote, VoteCount


class OptionalContentError(Exception):
    def __init__(self, detail, status_code=400, code='invalid_optional_content'):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code
        self.code = code


def _optional_content_type():
    return ContentType.objects.get_for_model(NodeOptionalContent)


def replace_node_optional_contents(node, items, user):
    """Replace the node's optional list when the author sends one.

    Items that include an id are updated in place so reviews, likes, and
    comments survive a title or order change. Missing ids are deleted.
    """
    if not isinstance(items, list):
        raise OptionalContentError('optional_contents must be a list.')

    prepared = []
    seen_content_ids = set()
    seen_ids = set()
    for index, raw in enumerate(items, start=1):
        if not isinstance(raw, dict):
            raise OptionalContentError(f'Item {index} is invalid.')
        kind = raw.get('kind')
        title = (raw.get('title') or '').strip()
        item_id = raw.get('id')
        if item_id in ('', None):
            item_id = None
        else:
            try:
                item_id = int(item_id)
            except (TypeError, ValueError):
                raise OptionalContentError(f'Item {index} has an invalid id.')
            if item_id in seen_ids:
                raise OptionalContentError('Each optional item can appear only once.')
            seen_ids.add(item_id)

        if kind == NodeOptionalContent.KIND_INTERNAL:
            content, default_title = _library_content(raw, user)
            if content.id in seen_content_ids:
                raise OptionalContentError(
                    'The same content cannot be listed twice on a node.',
                    code='duplicate_content',
                )
            seen_content_ids.add(content.id)
            if not title:
                title = default_title
            if not title:
                raise OptionalContentError(
                    'Each optional item needs a title.',
                    code='missing_title',
                )
            prepared.append({
                'id': item_id,
                'kind': kind,
                'title': title,
                'content': content,
                'url': '',
            })
        elif kind == NodeOptionalContent.KIND_EXTERNAL:
            url = (raw.get('url') or '').strip()
            if not url:
                raise OptionalContentError(
                    'A website link needs a URL.',
                    code='invalid_url',
                )
            try:
                URLValidator()(url)
            except ValidationError:
                raise OptionalContentError(
                    'Enter a valid URL.',
                    code='invalid_url',
                )
            if not title:
                raise OptionalContentError(
                    'Each website link needs a title.',
                    code='missing_title',
                )
            prepared.append({
                'id': item_id,
                'kind': kind,
                'title': title,
                'content': None,
                'url': url,
            })
        else:
            raise OptionalContentError(
                'Optional content must be saved content or a website link.',
            )

    with transaction.atomic():
        existing = {
            item.id: item
            for item in node.optional_contents.select_for_update()
        }
        unknown = seen_ids - set(existing)
        if unknown:
            raise OptionalContentError(
                'Optional content does not belong to this node.',
                code='not_on_node',
            )

        for item_id, item in existing.items():
            if item_id not in seen_ids:
                item.delete()

        keep_ids = [payload['id'] for payload in prepared if payload['id']]
        for offset, item_id in enumerate(keep_ids, start=1):
            # A temporary website row releases the saved-content unique key
            # without violating the kind check while orders are rewritten.
            NodeOptionalContent.objects.filter(pk=item_id).update(
                kind=NodeOptionalContent.KIND_EXTERNAL,
                content=None,
                url=f'https://optional-content.invalid/{item_id}',
                order=100000 + offset,
            )

        saved = []
        for order, payload in enumerate(prepared, start=1):
            if payload['id']:
                item = existing[payload['id']]
                item.refresh_from_db()
            else:
                item = NodeOptionalContent(node=node)
            item.kind = payload['kind']
            item.title = payload['title']
            item.content = payload['content']
            item.url = payload['url']
            item.order = order
            try:
                item.full_clean()
            except ValidationError as exc:
                message = _validation_message(exc)
                raise OptionalContentError(message) from exc
            item.save()
            saved.append(item)
        return saved


def _library_content(raw, user):
    profile_id = raw.get('content_profile_id')
    content_id = raw.get('content_id')
    profile = None
    if profile_id not in ('', None):
        profile = (
            ContentProfile.objects.filter(pk=profile_id, user=user)
            .select_related('content')
            .first()
        )
    elif content_id not in ('', None):
        profile = (
            ContentProfile.objects.filter(content_id=content_id, user=user)
            .select_related('content')
            .first()
        )
    if profile is None or profile.content_id is None:
        raise OptionalContentError(
            'Choose content from your library.',
            code='not_in_library',
        )
    default_title = (profile.display_title or profile.content.original_title or '').strip()
    return profile.content, default_title


def _validation_message(exc):
    if getattr(exc, 'message_dict', None):
        parts = []
        for messages in exc.message_dict.values():
            parts.extend(messages)
        if parts:
            return parts[0]
    if getattr(exc, 'messages', None):
        return exc.messages[0]
    return 'Invalid optional content.'


def _reaction_maps(ids, user):
    """Reviewed flags, vote totals, the caller's vote, and comment totals."""
    reviewed_ids = set()
    user_votes = {}
    vote_counts = {}
    comment_counts = {}
    if not ids:
        return reviewed_ids, user_votes, vote_counts, comment_counts

    authenticated = bool(user and getattr(user, 'is_authenticated', False))
    if authenticated:
        reviewed_ids = set(
            NodeOptionalContentReview.objects.filter(
                user=user,
                optional_content_id__in=ids,
            ).values_list('optional_content_id', flat=True)
        )
    from django.db.models import Count

    content_type = _optional_content_type()
    vote_counts = dict(
        VoteCount.objects.filter(
            content_type=content_type,
            object_id__in=ids,
            topic__isnull=True,
        ).values_list('object_id', 'vote_count')
    )
    if authenticated:
        user_votes = dict(
            Vote.objects.filter(
                user=user,
                content_type=content_type,
                object_id__in=ids,
                topic__isnull=True,
            ).values_list('object_id', 'value')
        )
    comment_counts = dict(
        Comment.objects.filter(
            content_type=content_type,
            object_id__in=ids,
            topic__isnull=True,
            is_active=True,
        ).values('object_id').annotate(total=Count('id')).values_list('object_id', 'total')
    )
    return reviewed_ids, user_votes, vote_counts, comment_counts


def _serialize_optional_item(item, reviewed_ids, user_votes, vote_counts, comment_counts, include_node=False):
    if item.kind == NodeOptionalContent.KIND_EXTERNAL:
        href = item.url
        media_type = None
        content_id = None
    else:
        content_id = item.content_id
        href = f'/content/{content_id}/library' if content_id else ''
        media_type = item.content.media_type if item.content_id and item.content else None
    payload = {
        'id': item.id,
        'kind': item.kind,
        'title': item.title,
        'order': item.order,
        'url': item.url or '',
        'content_id': content_id,
        'href': href,
        'media_type': media_type,
        'reviewed': item.id in reviewed_ids,
        'vote_count': vote_counts.get(item.id, 0),
        'user_vote': user_votes.get(item.id, 0),
        'comment_count': comment_counts.get(item.id, 0),
    }
    if include_node:
        payload['node_id'] = item.node_id
        payload['node_title'] = item.node.title
        payload['node_order'] = item.node.order
    return payload


def serialize_optional_contents(node, user):
    """Read model for the node page. Path list payloads do not call this."""
    items = list(node.optional_contents.select_related('content').order_by('order', 'id'))
    reviewed_ids, user_votes, vote_counts, comment_counts = _reaction_maps(
        [item.id for item in items],
        user,
    )
    return [
        _serialize_optional_item(item, reviewed_ids, user_votes, vote_counts, comment_counts)
        for item in items
    ]


def serialize_path_optional_missions(knowledge_path, user):
    """Every optional item on a path, in mission order, with votes and comments."""
    if knowledge_path is None:
        return []
    items = list(
        NodeOptionalContent.objects.filter(node__knowledge_path=knowledge_path)
        .select_related('content', 'node')
        .order_by('node__order', 'node_id', 'order', 'id')
    )
    reviewed_ids, user_votes, vote_counts, comment_counts = _reaction_maps(
        [item.id for item in items],
        user,
    )
    return [
        _serialize_optional_item(
            item,
            reviewed_ids,
            user_votes,
            vote_counts,
            comment_counts,
            include_node=True,
        )
        for item in items
    ]


def user_has_reviewed(item, user):
    if not user or not getattr(user, 'is_authenticated', False):
        return False
    return NodeOptionalContentReview.objects.filter(
        user=user,
        optional_content=item,
    ).exists()


def set_optional_content_reviewed(item, user, reviewed):
    if reviewed:
        review, _created = NodeOptionalContentReview.objects.get_or_create(
            user=user,
            optional_content=item,
        )
        return review
    NodeOptionalContentReview.objects.filter(
        user=user,
        optional_content=item,
    ).delete()
    return None


def reader_can_open_node(request, node):
    """Same gate as opening the node page: path access and club release."""
    from book_clubs.services import is_node_released_for_club, resolve_book_club_context

    knowledge_path = node.knowledge_path
    params = getattr(request, 'query_params', None)
    if params is None:
        params = getattr(request, 'GET', {})
    book_club = resolve_book_club_context(
        knowledge_path,
        request.user,
        params.get('club'),
    )
    course = resolve_course_for_path(
        knowledge_path,
        request.user,
        params.get('course'),
    )
    if not user_has_path_access(
        request.user,
        knowledge_path,
        book_club=book_club,
        wallet_address=wallet_from_request(request),
        course=course,
    ):
        return {
            'detail': 'Este camino requiere pago para acceder a los nodos.',
            'code': 'path_payment_required',
            'status': 403,
        }
    if book_club:
        released, opens_at = is_node_released_for_club(node, book_club, request.user)
        if not released:
            return {
                'detail': 'Esta misión todavía no ha sido desbloqueada para el club.',
                'code': 'club_mission_not_released',
                'opens_at': opens_at,
                'status': 403,
            }
    return None


def optional_content_reply_block(request, parent_comment):
    """Block replies on an optional item until the author has reviewed it."""
    content_type = _optional_content_type()
    if parent_comment.content_type_id != content_type.id:
        return None
    item = (
        NodeOptionalContent.objects.select_related('node__knowledge_path')
        .filter(pk=parent_comment.object_id)
        .first()
    )
    if item is None:
        return {'detail': 'Not found.', 'status': 404}
    blocked = reader_can_open_node(request, item.node)
    if blocked is not None:
        return blocked
    if not user_has_reviewed(item, request.user):
        return {
            'detail': 'Review this item before commenting.',
            'code': 'review_required',
            'status': 403,
        }
    return None
