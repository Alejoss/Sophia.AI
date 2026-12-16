"""Author estimates of how long a knowledge-path node takes to complete.

The stored value is whole minutes on ``Node.estimated_minutes``. A path total
is the sum of the nodes that have an estimate. ``estimated_minutes_complete``
is true only when the path has nodes and every node has an estimate.
"""

from django.db.models import Count, Q, Sum

MAX_ESTIMATED_MINUTES = 43200  # 30 days


class EstimatedMinutesError(ValueError):
    """estimated_minutes was present but not a whole number of minutes."""


def parse_estimated_minutes(value):
    """Minutes to complete a node. Blank means unset."""
    if value is None or value == '':
        return None
    if isinstance(value, bool):
        raise EstimatedMinutesError()
    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return None
        if not raw.isdigit():
            raise EstimatedMinutesError()
        value = int(raw)
    if isinstance(value, float) or not isinstance(value, int):
        raise EstimatedMinutesError()
    if value < 1 or value > MAX_ESTIMATED_MINUTES:
        raise EstimatedMinutesError()
    return value


def estimated_minutes_error_detail():
    return (
        'estimated_minutes debe ser un entero de minutos entre 1 y '
        f'{MAX_ESTIMATED_MINUTES}, o null para quitarlo.'
    )


def annotate_path_estimated_duration(queryset):
    """Attach path totals so list serializers do not query nodes per path."""
    return queryset.annotate(
        _estimated_minutes=Sum('nodes__estimated_minutes'),
        _estimated_node_count=Count(
            'nodes',
            filter=Q(nodes__estimated_minutes__isnull=False),
            distinct=True,
        ),
        _node_count=Count('nodes', distinct=True),
    )


def path_estimated_duration(path):
    """Return ``(estimated_minutes, estimated_minutes_complete)`` for a path."""
    if hasattr(path, '_node_count'):
        node_count = path._node_count or 0
        estimated_count = getattr(path, '_estimated_node_count', 0) or 0
        minutes = getattr(path, '_estimated_minutes', None)
    else:
        nodes = list(path.nodes.all())
        node_count = len(nodes)
        values = [node.estimated_minutes for node in nodes if node.estimated_minutes]
        estimated_count = len(values)
        minutes = sum(values) if values else None
    complete = node_count > 0 and estimated_count == node_count
    if not minutes:
        minutes = None
    return minutes, complete
