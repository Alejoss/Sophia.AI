"""Staff dashboard API for courses. Public checkout stays on payments.views."""

from django.db.models import Count, Prefetch
from django.shortcuts import get_object_or_404
from django.utils.text import slugify
from rest_framework import serializers, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from content.image_utils import validate_cover_image_size
from content.utils import build_media_url
from events.models import Event
from payments.models import Course, CourseEvent

RESERVED_COURSE_CODES = {'nuevo'}


def unique_course_code(title):
    base = (slugify(title) or 'curso')[:64]
    if base in RESERVED_COURSE_CODES:
        base = f'{base}-curso'[:64]
    code = base
    counter = 2
    while Course.objects.filter(code=code).exists():
        suffix = f'-{counter}'
        code = f'{base[:64 - len(suffix)]}{suffix}'
        counter += 1
    return code


def _course_queryset():
    event_links = (
        CourseEvent.objects.filter(event__deleted=False)
        .select_related('event')
    )
    return (
        Course.objects.select_related('knowledge_path', 'topic')
        .prefetch_related(Prefetch('course_events', queryset=event_links))
        .annotate(event_count=Count('course_events'))
    )


def _serialize_course(course, request, *, many=False):
    return StaffCourseSerializer(
        course,
        many=many,
        context={'request': request},
    ).data


class StaffCourseSerializer(serializers.ModelSerializer):
    knowledge_path_title = serializers.SerializerMethodField()
    topic_title = serializers.SerializerMethodField()
    description = serializers.SerializerMethodField()
    cover_image = serializers.SerializerMethodField()
    is_for_sale = serializers.BooleanField(read_only=True)
    landing_path = serializers.CharField(read_only=True)
    event_count = serializers.SerializerMethodField()

    class Meta:
        model = Course
        fields = [
            'id',
            'code',
            'title',
            'price_usd',
            'sales_enabled',
            'public_landing',
            'knowledge_path',
            'knowledge_path_title',
            'topic',
            'topic_title',
            'description',
            'cover_image',
            'starts_at',
            'ends_at',
            'status',
            'is_for_sale',
            'landing_path',
            'event_count',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields

    def get_knowledge_path_title(self, obj):
        return obj.knowledge_path.title if obj.knowledge_path_id else None

    def get_topic_title(self, obj):
        return obj.topic.title if obj.topic_id else None

    def get_description(self, obj):
        return obj.display_description()

    def get_cover_image(self, obj):
        # storage.url() follows AWS_S3_URL_PROTOCOL. build_media_url is the
        # same absolute public URL the classroom already uses.
        return build_media_url(obj.cover_image, self.context.get('request'))

    def get_event_count(self, obj):
        annotated = getattr(obj, 'event_count', None)
        if annotated is not None and not callable(annotated):
            return annotated
        return obj.course_events.count()


class StaffCourseWriteSerializer(serializers.ModelSerializer):
    code = serializers.SlugField(max_length=64, required=False, allow_blank=True)
    cover_image = serializers.ImageField(required=False, allow_null=True, allow_empty_file=True)

    class Meta:
        model = Course
        fields = [
            'code',
            'title',
            'price_usd',
            'sales_enabled',
            'public_landing',
            'knowledge_path',
            'topic',
            'description',
            'cover_image',
            'starts_at',
            'ends_at',
            'status',
        ]
        extra_kwargs = {
            'knowledge_path': {'allow_null': True, 'required': False},
            'topic': {'allow_null': True, 'required': False},
            'price_usd': {'required': False},
            'sales_enabled': {'required': False},
            'public_landing': {'required': False},
            'description': {'required': False, 'allow_blank': True},
            'cover_image': {'required': False, 'allow_null': True},
            'starts_at': {'required': False, 'allow_null': True},
            'ends_at': {'required': False, 'allow_null': True},
            'status': {'required': False},
        }

    def validate_cover_image(self, value):
        if value in (None, ''):
            return None
        try:
            validate_cover_image_size(value)
        except ValueError as exc:
            raise serializers.ValidationError(str(exc)) from exc
        return value

    def validate_title(self, value):
        value = (value or '').strip()
        if not value:
            raise serializers.ValidationError('El título es obligatorio.')
        return value

    def validate_price_usd(self, value):
        if value is None or value < 0:
            raise serializers.ValidationError('El precio no puede ser negativo.')
        return value

    def validate_code(self, value):
        value = (value or '').strip()
        if self.instance is not None:
            return self.instance.code
        if not value:
            return ''
        if value in RESERVED_COURSE_CODES:
            raise serializers.ValidationError('Elige otro código. «nuevo» está reservado.')
        if Course.objects.filter(code=value).exists():
            raise serializers.ValidationError('Ya existe un curso con este código.')
        return value

    def create(self, validated_data):
        code = validated_data.get('code') or unique_course_code(validated_data['title'])
        validated_data['code'] = code
        return super().create(validated_data)

    def update(self, instance, validated_data):
        if 'cover_image' in validated_data and validated_data['cover_image'] is None:
            if instance.cover_image:
                instance.cover_image.delete(save=False)
        return super().update(instance, validated_data)


class StaffCourseEventSerializer(serializers.ModelSerializer):
    event_id = serializers.IntegerField(source='event.id', read_only=True)
    title = serializers.CharField(source='event.title', read_only=True)
    date_start = serializers.DateTimeField(source='event.date_start', read_only=True)
    date_start_has_time = serializers.BooleanField(source='event.date_start_has_time', read_only=True)
    is_visible = serializers.BooleanField(source='event.is_visible', read_only=True)

    class Meta:
        model = CourseEvent
        fields = [
            'id',
            'event_id',
            'title',
            'date_start',
            'date_start_has_time',
            'is_visible',
            'created_at',
        ]
        read_only_fields = fields


class StaffCourseEventCreateSerializer(serializers.Serializer):
    event_id = serializers.IntegerField()

    def validate_event_id(self, value):
        try:
            return Event.objects.get(pk=value, deleted=False)
        except Event.DoesNotExist:
            raise serializers.ValidationError('Evento no encontrado.')

    def create(self, validated_data):
        course = self.context['course']
        event = validated_data['event_id']
        link, _created = CourseEvent.objects.get_or_create(course=course, event=event)
        return link


class StaffCourseListCreateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get(self, request):
        courses = _course_queryset().order_by('title')
        return Response(_serialize_course(courses, request, many=True))

    def post(self, request):
        serializer = StaffCourseWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        course = serializer.save()
        course = _course_queryset().get(pk=course.pk)
        return Response(_serialize_course(course, request), status=status.HTTP_201_CREATED)


class StaffCourseDetailView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get(self, request, course_code):
        course = get_object_or_404(_course_queryset(), code=course_code)
        return Response(_serialize_course(course, request))

    def patch(self, request, course_code):
        course = get_object_or_404(Course, code=course_code)
        serializer = StaffCourseWriteSerializer(course, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        course = _course_queryset().get(pk=course.pk)
        return Response(_serialize_course(course, request))


class StaffCourseEventListCreateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def get(self, request, course_code):
        course = get_object_or_404(Course, code=course_code)
        links = (
            CourseEvent.objects.filter(course=course, event__deleted=False)
            .select_related('event')
            .order_by('event__date_start', 'created_at')
        )
        return Response(StaffCourseEventSerializer(links, many=True).data)

    def post(self, request, course_code):
        course = get_object_or_404(Course, code=course_code)
        serializer = StaffCourseEventCreateSerializer(
            data=request.data, context={'course': course}
        )
        serializer.is_valid(raise_exception=True)
        link = serializer.save()
        link = CourseEvent.objects.select_related('event').get(pk=link.pk)
        return Response(StaffCourseEventSerializer(link).data, status=status.HTTP_201_CREATED)


class StaffCourseEventUnlinkView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def delete(self, request, course_code, pk):
        course = get_object_or_404(Course, code=course_code)
        link = get_object_or_404(CourseEvent, pk=pk, course=course)
        link.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
