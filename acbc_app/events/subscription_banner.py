"""The events-page banners for a visitor who is subscribed to upcoming events.

A visitor is subscribed when they registered for the event, or when they paid
for a course that includes it. Ended events are left out. Each banner opens
the published course page when the event has one, and the event page otherwise.
A start within the next week is called out as starting soon.
"""

from datetime import datetime, timedelta, timezone as datetime_timezone

from django.utils import timezone
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from events.featured import _banner_path, _schedule
from events.models import Event, EventRegistration, FeaturedEvent
from events.serializers import _landing_page_for_event
from payments.models import CourseEvent, CoursePurchase

SOON = timedelta(days=7)
_FAR = datetime.max.replace(tzinfo=datetime_timezone.utc)


def event_starts_soon(event, now=None):
    """True when the event has not started and its start falls within a week."""
    now = now or timezone.now()
    if not event.date_start or event.has_started(now):
        return False
    if not event.date_start_has_time:
        return event.date_start.date() <= (now.date() + SOON)
    return event.date_start <= now + SOON


def _rank(event, now):
    """Lower sorts first. Ended events are not candidates."""
    if FeaturedEvent.event_is_over(event, now):
        return None
    if event_starts_soon(event, now):
        tier = 0
    elif not event.has_started(now):
        tier = 1
    else:
        tier = 2
    return (tier, event.date_start or _FAR, event.id)


def _subscribed_event_ids(user):
    registered_ids = EventRegistration.objects.filter(
        user=user,
        registration_status='REGISTERED',
        event__deleted=False,
    ).values_list('event_id', flat=True)
    enrolled_course_ids = CoursePurchase.objects.filter(
        user=user,
        payment_status='PAID',
    ).values_list('course_id', flat=True)
    course_event_ids = CourseEvent.objects.filter(
        course_id__in=enrolled_course_ids,
        event__deleted=False,
        event__is_visible=True,
    ).values_list('event_id', flat=True)
    return set(registered_ids) | set(course_event_ids)


def _banner_payload(event, now):
    landing = _landing_page_for_event(event)
    return {
        'event_id': event.id,
        'title': event.title,
        'course_title': (landing or {}).get('title') or '',
        'path': _banner_path(event),
        'has_course_page': bool(landing and landing.get('path')),
        'landing_path': (landing or {}).get('path') or '',
        'starts_soon': event_starts_soon(event, now),
        **_schedule(event),
    }


def subscription_banners_for(user, request=None, now=None):
    """Every current subscription banner for this visitor, soonest first."""
    if not getattr(user, 'is_authenticated', False):
        return []
    now = now or timezone.now()
    event_ids = _subscribed_event_ids(user)
    if not event_ids:
        return []
    events = (
        Event.objects
        .filter(id__in=event_ids, deleted=False)
        .prefetch_related('course_links__course')
    )
    ranked = []
    for event in events:
        rank = _rank(event, now)
        if rank is None:
            continue
        ranked.append((rank, event))
    ranked.sort(key=lambda item: item[0])
    return [_banner_payload(event, now) for _, event in ranked]


def subscription_banner_for(user, request, now=None):
    """The first subscription banner for this visitor, or None."""
    banners = subscription_banners_for(user, request, now=now)
    return banners[0] if banners else None


class SubscriptionBannerView(APIView):
    """Banners for the signed-in visitor's current subscriptions. Anonymous visitors get none."""

    permission_classes = [AllowAny]

    def get(self, request):
        return Response(subscription_banners_for(request.user, request))
