"""The events-page banner for a visitor who is registered for an event.

It reuses the desktop and mobile images configured for that event. The link
opens the published course page when the event has one, and the event page
otherwise. A start within the next week is called out as starting soon.
"""

from datetime import datetime, timedelta, timezone as datetime_timezone

from django.utils import timezone
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from content.utils import build_media_url
from events.featured import _banner_path, _schedule
from events.models import EventRegistration, FeaturedEvent
from events.serializers import _landing_page_for_event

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


def _placement_images(event, request):
    placement = getattr(event, 'feature_placement', None)
    if placement is None or not placement.has_both_images:
        return None, None
    return (
        build_media_url(placement.desktop_image, request),
        build_media_url(placement.mobile_image, request),
    )


def _rank(event, now):
    """Lower sorts first. Ended events are not candidates."""
    if FeaturedEvent.event_is_over(event, now):
        return None
    landing = _landing_page_for_event(event)
    if event_starts_soon(event, now):
        tier = 0
    elif landing:
        tier = 1
    elif not event.has_started(now):
        tier = 2
    else:
        tier = 3
    return (tier, event.date_start or _FAR, event.id)


def subscription_banner_for(user, request, now=None):
    """The one subscription banner for this visitor, or None."""
    if not getattr(user, 'is_authenticated', False):
        return None
    now = now or timezone.now()
    registrations = (
        EventRegistration.objects
        .filter(user=user, registration_status='REGISTERED', event__deleted=False)
        .select_related('event', 'event__feature_placement')
        .prefetch_related('event__course_links__course')
    )
    chosen = None
    chosen_rank = None
    for registration in registrations:
        rank = _rank(registration.event, now)
        if rank is None:
            continue
        if chosen_rank is None or rank < chosen_rank:
            chosen = registration.event
            chosen_rank = rank
    if chosen is None:
        return None
    landing = _landing_page_for_event(chosen)
    desktop_image, mobile_image = _placement_images(chosen, request)
    return {
        'event_id': chosen.id,
        'title': chosen.title,
        'path': _banner_path(chosen),
        'has_course_page': bool(landing and landing.get('path')),
        'starts_soon': event_starts_soon(chosen, now),
        'desktop_image': desktop_image,
        'mobile_image': mobile_image,
        **_schedule(chosen),
    }


class SubscriptionBannerView(APIView):
    """Banner for the signed-in visitor's registration. Anonymous visitors get none."""

    permission_classes = [AllowAny]

    def get(self, request):
        return Response(subscription_banner_for(request.user, request))
