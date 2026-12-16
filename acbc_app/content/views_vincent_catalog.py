"""Vincent machine endpoint to correct an existing content profile.

The local worker lists a collection with the public collection-content GET,
then patches the profile id it found. The Vincent key is an operator secret:
this route is not limited to VINCENT_ACTOR_USER_ID, and it may set the shared
work date and playback duration even when other libraries already point at
the same content.
"""
from django.db import transaction
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from content.permissions import VincentMachinePermission
from content.models import ContentProfile
from content.serializers import ContentProfileSerializer
from content.views import AuthoredOnError, authored_on_error_response, parse_authored_on

PROFILE_FIELDS = (
    'title',
    'author',
    'personal_note',
    'is_visible',
    'is_producer',
)
CONTENT_TEXT_FIELDS = ('original_title', 'original_author')
TEXT_MAX_LENGTH = 255
DURATION_MS_MAX = 2_147_483_647


class DurationError(Exception):
    """duration_ms was present but not a whole number of milliseconds."""


def parse_duration_ms(value):
    """Playback length in milliseconds. Blank means unset."""
    if value is None or value == '':
        return None
    if isinstance(value, bool):
        raise DurationError()
    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return None
        if not raw.isdigit():
            raise DurationError()
        value = int(raw)
    if isinstance(value, float) or not isinstance(value, int):
        raise DurationError()
    if value < 0 or value > DURATION_MS_MAX:
        raise DurationError()
    return value


def duration_error_response():
    return Response(
        {
            'duration_ms': [
                'duration_ms debe ser un entero de milisegundos mayor o igual a 0, o null para quitarlo.'
            ]
        },
        status=status.HTTP_400_BAD_REQUEST,
    )


def _flag(value):
    if isinstance(value, str):
        return value.strip().lower() in ('true', '1', 'yes', 'on')
    return bool(value)


def _blank_text(value):
    if value is None:
        return None
    text = str(value).strip()
    return text or None


class VincentContentProfileUpdateView(APIView):
    """Patch one content profile's card fields, work date, and playback duration."""

    authentication_classes = []
    permission_classes = [VincentMachinePermission]
    parser_classes = (MultiPartParser, FormParser, JSONParser)

    def patch(self, request, content_profile_id):
        profile = (
            ContentProfile.objects.select_related('content')
            .filter(pk=content_profile_id)
            .first()
        )
        if profile is None:
            return Response(
                {'error': 'Perfil de contenido no encontrado'},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            content_updates = self._content_updates(request)
        except AuthoredOnError:
            return authored_on_error_response()
        except DurationError:
            return duration_error_response()
        if isinstance(content_updates, Response):
            return content_updates

        profile_data, thumbnail_error = self._profile_data(request)
        if thumbnail_error is not None:
            return thumbnail_error

        if not content_updates and not profile_data:
            return Response(
                {'error': 'No hay campos para actualizar.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        visibility_error = self._visibility_error(profile, request)
        if visibility_error is not None:
            return visibility_error

        serializer = None
        if profile_data:
            serializer = ContentProfileSerializer(
                profile,
                data=profile_data,
                partial=True,
                context={'request': request},
            )
            if not serializer.is_valid():
                return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            if content_updates:
                for field, value in content_updates.items():
                    setattr(profile.content, field, value)
                profile.content.save(update_fields=list(content_updates))
            if serializer is not None:
                serializer.save()

        if serializer is None:
            serializer = ContentProfileSerializer(profile, context={'request': request})
        return Response(serializer.data, status=status.HTTP_200_OK)

    def _content_updates(self, request):
        updates = {}
        if 'authored_on' in request.data:
            updates['authored_on'] = parse_authored_on(request.data.get('authored_on'))
        if 'duration_ms' in request.data:
            updates['duration_ms'] = parse_duration_ms(request.data.get('duration_ms'))
        for field in CONTENT_TEXT_FIELDS:
            if field not in request.data:
                continue
            text = _blank_text(request.data.get(field))
            if text is not None and len(text) > TEXT_MAX_LENGTH:
                return Response(
                    {field: [f'{field} no puede superar {TEXT_MAX_LENGTH} caracteres.']},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            updates[field] = text
        return updates

    def _profile_data(self, request):
        data = {}
        for field in PROFILE_FIELDS:
            if field not in request.data:
                continue
            value = request.data.get(field)
            if field in ('title', 'author', 'personal_note') and value is None:
                value = ''
            data[field] = value

        if 'thumbnail' in request.FILES:
            data['thumbnail'] = request.FILES['thumbnail']
        elif 'thumbnail' in request.data:
            raw = request.data.get('thumbnail')
            if raw in (None, '', 'null'):
                data['thumbnail'] = None
            else:
                return None, Response(
                    {'thumbnail': ['thumbnail debe ser un archivo de imagen o null para quitarlo.']},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        return data, None

    def _visibility_error(self, profile, request):
        if 'is_visible' not in request.data:
            return None
        requested_visible = _flag(request.data.get('is_visible'))
        if 'is_producer' in request.data:
            effective_is_producer = _flag(request.data.get('is_producer'))
        else:
            effective_is_producer = bool(profile.is_producer)
        if not requested_visible and not effective_is_producer:
            return Response(
                {'error': 'Debe reclamar ser el productor para cambiar la visibilidad'},
                status=status.HTTP_403_FORBIDDEN,
            )
        return None
