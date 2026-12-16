from django.db.models import Max, Value, Q
from django.db.models.functions import Coalesce
from rest_framework import serializers

from content.models import (
    Library,
    Collection,
    Content,
    Topic,
    TopicTimeline,
    TopicTimelineEntry,
    TopicTimelineEntryContent,
    TopicTimelineEntrySuggestion,
    TopicTimelineEntrySuggestionContent,
    TopicTimelineEntryContentSuggestion,
    ContentProfile,
    FileDetails,
    Publication,
    TopicModeratorInvitation,
    ContentSuggestion,
    FileSuggestion,
    ContentTranscript,
    ContentEmbedding,
    TopicCreationRequest,
    TranscriptAnchor,
    TranscriptAnchorRequest,
    TopicChatQuery,
    TopicPurchase,
)
from content.utils import build_media_url
from content.image_utils import (
    validate_cover_image_size,
    validate_content_profile_thumbnail_size,
    generate_content_profile_thumbnail_preview,
    delete_content_profile_thumbnail_preview,
)
from knowledge_paths.models import KnowledgePath, Node
from profiles.serializers import UserSerializer


def _content_has_transcript(obj):
    """True if Content has a ContentTranscript row (uses annotation when present)."""
    if 'has_transcript' in obj.__dict__:
        return bool(obj.__dict__['has_transcript'])
    return ContentTranscript.objects.filter(content_id=obj.pk).exists()


def _content_transcript_btc_anchored(obj):
    """True if any TranscriptAnchor for this content has a non-empty btc_txid."""
    if 'transcript_btc_anchored' in obj.__dict__:
        return bool(obj.__dict__['transcript_btc_anchored'])
    return (
        TranscriptAnchor.objects.filter(content_id=obj.pk)
        .exclude(btc_txid='')
        .exists()
    )


def _request_is_authenticated(context):
    """True when the serializer context has a logged-in user."""
    request = (context or {}).get('request')
    user = getattr(request, 'user', None)
    return bool(user and getattr(user, 'is_authenticated', False))


def _content_file_url(file_field, context):
    """Storage URL for the content file. Guests never receive a downloadable URL."""
    if not file_field:
        return None
    if not _request_is_authenticated(context):
        return None
    return build_media_url(file_field, (context or {}).get('request'))


def _content_profile_thumbnail_urls(profile, request):
    """Absolute URLs for full custom thumbnail and listing-sized preview."""
    thumb = build_media_url(profile.thumbnail, request) if profile.thumbnail else None
    preview = (
        build_media_url(profile.thumbnail_preview, request)
        if profile.thumbnail_preview
        else None
    )
    if preview and getattr(profile, 'updated_at', None):
        sep = '&' if '?' in preview else '?'
        preview = f"{preview}{sep}t={int(profile.updated_at.timestamp())}"
    return thumb, preview


class LibrarySerializer(serializers.ModelSerializer):
    class Meta:
        model = Library
        fields = ['id', 'name', 'user']


class FileDetailsSerializer(serializers.ModelSerializer):
    file = serializers.SerializerMethodField()
    url = serializers.SerializerMethodField()

    class Meta:
        model = FileDetails
        fields = [
            'file', 'file_size', 'uploaded_at', 'url',
            'og_description', 'og_image', 'og_type', 'og_site_name'
        ]

    def _get_file_url(self, obj):
        """Return absolute media URL. Guests get metadata only, not the file URL."""
        return _content_file_url(obj.file, self.context)

    def get_file(self, obj):
        return self._get_file_url(obj)

    def get_url(self, obj):
        return self._get_file_url(obj)


class ContentSerializer(serializers.ModelSerializer):
    file_details = serializers.SerializerMethodField()
    topics = serializers.PrimaryKeyRelatedField(many=True, read_only=True)
    vote_count = serializers.SerializerMethodField()
    user_vote = serializers.SerializerMethodField()
    favicon = serializers.SerializerMethodField()
    has_file_available = serializers.SerializerMethodField()
    is_original_uploader = serializers.SerializerMethodField()
    can_suggest_file = serializers.SerializerMethodField()
    has_transcript = serializers.SerializerMethodField()
    transcript_btc_anchored = serializers.SerializerMethodField()

    class Meta:
        model = Content
        fields = [
            'id', 'media_type', 'file_details', 'topics', 'created_at', 'authored_on',
            'duration_ms',
            'original_title', 'original_author', 'uploaded_by', 'url',
            'has_spanish_subtitles', 'has_spanish_dubbing',
            'vote_count', 'user_vote', 'favicon',
            'has_file_available', 'is_original_uploader', 'can_suggest_file',
            'has_transcript', 'transcript_btc_anchored',
        ]
        read_only_fields = ['duration_ms']
    
    def get_file_details(self, obj):
        try:
            # Try to get file_details from the object first
            if hasattr(obj, 'file_details') and obj.file_details:
                serializer = FileDetailsSerializer(obj.file_details, context=self.context)
                return serializer.data
            else:
                # If file_details are not loaded, try to get them from the database
                try:
                    from content.models import FileDetails
                    file_details = FileDetails.objects.get(content=obj)
                    serializer = FileDetailsSerializer(file_details, context=self.context)
                    return serializer.data
                except FileDetails.DoesNotExist:
                    return None
                except Exception as db_error:
                    return None
        except Exception as e:
            print(f"Error serializing file_details for content {obj.id}: {str(e)}")
            # Return None instead of failing the entire serialization
            return None
    
    def get_vote_count(self, obj):
        if 'vote_count_value' in obj.__dict__:
            return obj.__dict__['vote_count_value']
        topic = self.context.get('topic')
        return obj.get_vote_count(topic)

    def get_user_vote(self, obj):
        if 'user_vote_value' in obj.__dict__:
            return obj.__dict__['user_vote_value']
        request = self.context.get('request')
        topic = self.context.get('topic')
        if not request or not request.user.is_authenticated:
            return 0
        return obj.get_user_vote(request.user, topic)

    def get_favicon(self, obj):
        """Get favicon URL for URL-based content"""
        try:
            if not obj.url or obj.media_type != 'TEXT':
                return None
                
            # Special cases for known platforms
            if 'youtube.com' in obj.url or 'youtu.be' in obj.url:
                return 'https://www.youtube.com/favicon.ico'
            if 'medium.com' in obj.url:
                return 'https://medium.com/favicon.ico'
            if 'patreon.com' in obj.url:
                return 'https://www.patreon.com/favicon.ico'
                
            # Get from Open Graph metadata if available
            if hasattr(obj, 'file_details') and obj.file_details and obj.file_details.og_site_name:
                try:
                    from urllib.parse import urlparse
                    hostname = urlparse(obj.url).hostname
                    return f'https://{hostname}/favicon.ico'
                except:
                    pass
            return None
        except Content.file_details.RelatedObjectDoesNotExist:
            # If no file_details exist but we have a URL, try to get favicon from URL
            if obj.url:
                try:
                    from urllib.parse import urlparse
                    hostname = urlparse(obj.url).hostname
                    return f'https://{hostname}/favicon.ico'
                except:
                    pass
            return None

    def _has_file(self, obj):
        return bool(getattr(getattr(obj, 'file_details', None), 'file', None))

    def get_has_file_available(self, obj):
        return self._has_file(obj)

    def get_has_transcript(self, obj):
        return _content_has_transcript(obj)

    def get_transcript_btc_anchored(self, obj):
        return _content_transcript_btc_anchored(obj)

    def get_is_original_uploader(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False
        return bool(obj.uploaded_by_id and obj.uploaded_by_id == request.user.id)

    def get_can_suggest_file(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False
        if not obj.url:
            return False
        if self._has_file(obj):
            return False
        return bool(obj.uploaded_by_id and obj.uploaded_by_id != request.user.id)

    def update(self, instance, validated_data):
        print(f"\n=== ContentSerializer update ===")
        print(f"Instance before update: {instance}")
        print(f"Instance URL before update: {instance.url}")
        print(f"Validated data: {validated_data}")
        
        # Call the parent update method
        updated_instance = super().update(instance, validated_data)
        
        print(f"Instance after update: {updated_instance}")
        print(f"Instance URL after update: {updated_instance.url}")
        
        return updated_instance


class ContentProfileSerializer(serializers.ModelSerializer):
    collection_name = serializers.CharField(source='collection.name', read_only=True)
    content = ContentSerializer(read_only=True)
    is_visible = serializers.BooleanField(default=True)
    is_producer = serializers.BooleanField(default=False)
    user = UserSerializer(read_only=True)
    thumbnail = serializers.ImageField(required=False, allow_null=True)
    thumbnail_preview = serializers.ImageField(read_only=True, required=False)

    def validate_thumbnail(self, value):
        if value:
            try:
                validate_content_profile_thumbnail_size(value)
            except ValueError as e:
                raise serializers.ValidationError(str(e)) from e
        return value

    def create(self, validated_data):
        instance = super().create(validated_data)
        if instance.thumbnail:
            generate_content_profile_thumbnail_preview(instance)
        return instance

    def update(self, instance, validated_data):
        thumbnail_updated = 'thumbnail' in validated_data
        instance = super().update(instance, validated_data)
        if thumbnail_updated:
            delete_content_profile_thumbnail_preview(instance, save=False)
            if instance.thumbnail:
                generate_content_profile_thumbnail_preview(instance)
        return instance

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        thumb, preview = _content_profile_thumbnail_urls(instance, request)
        data['thumbnail'] = thumb
        data['thumbnail_preview'] = preview
        return data

    class Meta:
        model = ContentProfile
        fields = [
            'id', 'title', 'author', 'personal_note', 'thumbnail', 'thumbnail_preview',
            'is_visible', 'is_producer', 'collection', 'collection_name', 'content', 'user',
        ]


class ContentWithSelectedProfileSerializer(ContentSerializer):
    selected_profile = serializers.SerializerMethodField()

    class Meta(ContentSerializer.Meta):
        fields = ContentSerializer.Meta.fields + ['selected_profile']

    def get_selected_profile(self, content):
        # Get the pre-selected profile from context
        profile = self.context.get('selected_profile')
        request = self.context.get('request')
        
        # If no direct selected_profile, check if we have selected_profiles dict
        if not profile and 'selected_profiles' in self.context:
            profile = self.context['selected_profiles'].get(content.id)
        
        if profile:
            thumb, preview = _content_profile_thumbnail_urls(profile, request)
            return {
                'id': profile.id,
                'title': profile.title or content.original_title,
                'author': profile.author or content.original_author,
                'personal_note': profile.personal_note,
                'thumbnail': thumb,
                'thumbnail_preview': preview,
                'is_visible': profile.is_visible,
                'is_producer': profile.is_producer,
                'user': profile.user.id,
                'user_username': profile.user.username,
                'created_at': profile.created_at.isoformat() if profile.created_at else None,
                'updated_at': profile.updated_at.isoformat() if profile.updated_at else None,
            }
        
        # Fallback to original content data
        return {
            'id': None,
            'title': content.original_title,
            'author': content.original_author,
            'personal_note': None,
            'thumbnail': None,
            'thumbnail_preview': None,
            'is_visible': True,
            'is_producer': False,
            'user': content.uploaded_by.id if content.uploaded_by else None,
            'user_username': content.uploaded_by.username if content.uploaded_by else None
        }


class CollectionSerializer(serializers.ModelSerializer):
    library_name = serializers.CharField(source='library.name', read_only=True)
    owner_id = serializers.IntegerField(source='library.user.id', read_only=True)
    owner_username = serializers.CharField(source='library.user.username', read_only=True)
    content_count = serializers.SerializerMethodField()
    is_owner = serializers.SerializerMethodField()
    description = serializers.CharField(
        max_length=300,
        required=False,
        allow_blank=True,
        default='',
    )

    banner = serializers.ImageField(required=False, allow_null=True)

    class Meta:
        model = Collection
        fields = [
            'id', 'name', 'description', 'library', 'library_name', 'is_public',
            'banner', 'content_count', 'owner_id', 'owner_username', 'is_owner',
        ]
        extra_kwargs = {
            'library': {'write_only': True}
        }

    def validate_banner(self, value):
        if not value:
            return value
        try:
            validate_cover_image_size(value)
        except ValueError as exc:
            raise serializers.ValidationError(str(exc)) from exc
        return value

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        data['banner'] = build_media_url(instance.banner, request) if instance.banner else None
        return data

    def get_is_owner(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False
        return obj.library.user_id == request.user.id

    def get_content_count(self, obj):
        return ContentProfile.objects.filter(collection=obj).count()


class PublicCollectionSummarySerializer(serializers.ModelSerializer):
    """List entry for discoverable public collections (library home)."""
    owner_id = serializers.IntegerField(source='library.user.id', read_only=True)
    owner_username = serializers.CharField(source='library.user.username', read_only=True)
    visible_item_count = serializers.IntegerField(read_only=True)
    banner = serializers.SerializerMethodField()

    class Meta:
        model = Collection
        fields = [
            'id', 'name', 'description', 'owner_id', 'owner_username',
            'visible_item_count', 'banner',
        ]

    def get_banner(self, obj):
        if not obj.banner:
            return None
        return build_media_url(obj.banner, self.context.get('request'))


class FeaturedTextThumbnailSerializer(serializers.ModelSerializer):
    """Compact card for search discovery / staff featured-book curation."""
    content_id = serializers.IntegerField(read_only=True)
    media_type = serializers.CharField(source='content.media_type', read_only=True)
    owner_username = serializers.CharField(source='user.username', read_only=True)
    collection_name = serializers.CharField(source='collection.name', read_only=True, allow_null=True)
    thumbnail = serializers.ImageField(read_only=True)
    thumbnail_preview = serializers.ImageField(read_only=True)

    class Meta:
        model = ContentProfile
        fields = [
            'id', 'content_id', 'title', 'author', 'thumbnail', 'thumbnail_preview',
            'media_type', 'owner_username', 'collection_name',
            'is_featured', 'featured_order',
        ]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        thumb, preview = _content_profile_thumbnail_urls(instance, request)
        data['thumbnail'] = thumb
        data['thumbnail_preview'] = preview
        if not data.get('title') and instance.content_id:
            data['title'] = instance.content.original_title
        return data


class TopicBasicSerializer(serializers.ModelSerializer):
    topic_image = serializers.ImageField(max_length=None, allow_empty_file=True, required=False)
    creator_username = serializers.CharField(source='creator.username', read_only=True)
    title = serializers.CharField(
        max_length=200,
        required=True,
        error_messages={
            'blank': 'Title cannot be empty.',
            'required': 'Title is required.',
            'max_length': 'Title cannot be longer than 200 characters.'
        }
    )

    topic_image_focal_x = serializers.FloatField(required=False, min_value=0, max_value=1)
    topic_image_focal_y = serializers.FloatField(required=False, min_value=0, max_value=1)

    topic_image_thumbnail = serializers.ImageField(read_only=True, required=False)
    indexed_transcript_count = serializers.SerializerMethodField()
    chat_can_enable = serializers.SerializerMethodField()
    is_paid_topic = serializers.BooleanField(read_only=True)
    is_for_sale = serializers.BooleanField(read_only=True)
    bch_direct_available = serializers.SerializerMethodField()
    user_has_consultas_access = serializers.SerializerMethodField()
    user_purchase_id = serializers.SerializerMethodField()

    class Meta:
        model = Topic
        fields = [
            'id', 'title', 'description', 'creator', 'creator_username', 'is_public',
            'chat_enabled', 'indexed_transcript_count', 'chat_can_enable',
            'reference_price', 'is_paid_topic', 'sales_enabled', 'is_for_sale',
            'bch_direct_available', 'user_has_consultas_access', 'user_purchase_id',
            'topic_image', 'topic_image_thumbnail', 'topic_image_focal_x', 'topic_image_focal_y',
        ]
        read_only_fields = [
            'creator', 'indexed_transcript_count', 'chat_can_enable',
            'reference_price', 'is_paid_topic', 'sales_enabled', 'is_for_sale',
            'bch_direct_available', 'user_has_consultas_access', 'user_purchase_id',
        ]

    def get_indexed_transcript_count(self, obj):
        annotated = getattr(obj, '_indexed_transcript_count', None)
        if annotated is not None:
            return annotated
        return obj.indexed_transcript_count()

    def get_chat_can_enable(self, obj):
        return obj.has_indexed_transcripts()

    def get_bch_direct_available(self, obj):
        from payments.bch_client import is_bch_direct_configured
        return bool(is_bch_direct_configured() and obj.is_for_sale)

    def get_user_has_consultas_access(self, obj):
        from content.topic_access import user_has_topic_consultas_access
        request = self.context.get('request')
        user = request.user if request else None
        return user_has_topic_consultas_access(user, obj)

    def get_user_purchase_id(self, obj):
        from content.topic_access import get_user_topic_purchase
        request = self.context.get('request')
        if not request or not getattr(request.user, 'is_authenticated', False):
            return None
        purchase = get_user_topic_purchase(request.user, obj)
        return purchase.id if purchase else None

    def validate_chat_enabled(self, value):
        if value is True:
            topic = self.instance
            if topic is None or not topic.has_indexed_transcripts():
                raise serializers.ValidationError(
                    'No se pueden activar las consultas: este tema aún no tiene '
                    'contenidos indexados (embeddings). '
                    'Transcribe e indexa al menos un contenido del tema primero.'
                )
        return value

    def to_representation(self, instance):
        ret = super().to_representation(instance)
        if instance.topic_image:
            url = build_media_url(instance.topic_image, self.context.get('request'))
            if url and getattr(instance, 'updated_at', None):
                sep = '&' if '?' in url else '?'
                ret['topic_image'] = f"{url}{sep}t={int(instance.updated_at.timestamp())}"
            else:
                ret['topic_image'] = url
        # Downsized cover for listings; falls back to None so the client can
        # use topic_image when no thumbnail exists yet.
        if instance.topic_image_thumbnail:
            turl = build_media_url(instance.topic_image_thumbnail, self.context.get('request'))
            if turl and getattr(instance, 'updated_at', None):
                sep = '&' if '?' in turl else '?'
                ret['topic_image_thumbnail'] = f"{turl}{sep}t={int(instance.updated_at.timestamp())}"
            else:
                ret['topic_image_thumbnail'] = turl
        else:
            ret['topic_image_thumbnail'] = None
        return ret

    def validate_title(self, value):
        if len(value.strip()) == 0:
            raise serializers.ValidationError("El título no puede estar vacío o contener solo espacios en blanco.")
        return value.strip()

    def validate_topic_image(self, value):
        if value:
            try:
                validate_cover_image_size(value)
            except ValueError as e:
                raise serializers.ValidationError(str(e)) from e
        return value


class TopicDetailSerializer(TopicBasicSerializer):
    contents = serializers.SerializerMethodField()
    moderators = UserSerializer(many=True, read_only=True)

    class Meta(TopicBasicSerializer.Meta):
        fields = TopicBasicSerializer.Meta.fields + ['contents', 'moderators']

    def get_contents(self, instance):
        ordered_contents = self.context.get('ordered_contents')
        if ordered_contents is not None:
            to_serialize = ordered_contents
        else:
            to_serialize = instance.contents.all()
        return ContentWithSelectedProfileSerializer(
            to_serialize,
            many=True,
            context={
                'request': self.context.get('request'),
                'topic': instance,
                'selected_profiles': self.context.get('selected_profiles', {}),
            }
        ).data

    def to_representation(self, instance):
        self.context['user'] = self.context.get('user')
        return super().to_representation(instance)


class TopicTimelineEntryContentSerializer(serializers.ModelSerializer):
    content = ContentWithSelectedProfileSerializer(read_only=True)
    content_id = serializers.PrimaryKeyRelatedField(
        queryset=Content.objects.all(),
        source='content',
        write_only=True,
    )

    class Meta:
        model = TopicTimelineEntryContent
        fields = ['id', 'content', 'content_id', 'order', 'caption']


class TopicTimelineEntrySerializer(serializers.ModelSerializer):
    contents = TopicTimelineEntryContentSerializer(
        source='entry_contents',
        many=True,
        required=False,
    )
    created_by_username = serializers.CharField(source='created_by.username', read_only=True)
    updated_by_username = serializers.CharField(source='updated_by.username', read_only=True)

    class Meta:
        model = TopicTimelineEntry
        fields = [
            'id',
            'title',
            'description',
            'start_date',
            'end_date',
            'order',
            'contents',
            'created_by',
            'created_by_username',
            'updated_by',
            'updated_by_username',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'created_by',
            'created_by_username',
            'updated_by',
            'updated_by_username',
            'created_at',
            'updated_at',
        ]

    def validate(self, attrs):
        start_date = attrs.get('start_date', getattr(self.instance, 'start_date', None))
        end_date = attrs.get('end_date', getattr(self.instance, 'end_date', None))
        if start_date and end_date and end_date < start_date:
            raise serializers.ValidationError({
                'end_date': 'La fecha final no puede ser anterior a la fecha inicial.'
            })

        entry_contents = attrs.get('entry_contents')
        if entry_contents is not None:
            topic = self.context.get('topic')
            if topic is None:
                timeline = self.context.get('timeline') or getattr(self.instance, 'timeline', None)
                topic = timeline.topic if timeline else None
            if topic is None:
                raise serializers.ValidationError('No se pudo validar el tema de la timeline.')

            seen_content_ids = set()
            invalid_content_ids = []
            duplicate_content_ids = []
            topic_content_ids = set(topic.contents.values_list('id', flat=True))
            for item in entry_contents:
                content = item.get('content')
                if content is None:
                    continue
                if content.id in seen_content_ids:
                    duplicate_content_ids.append(content.id)
                seen_content_ids.add(content.id)
                if content.id not in topic_content_ids:
                    invalid_content_ids.append(content.id)

            if duplicate_content_ids:
                raise serializers.ValidationError({
                    'contents': 'No se puede adjuntar el mismo contenido mas de una vez a la misma entrada.'
                })
            if invalid_content_ids:
                raise serializers.ValidationError({
                    'contents': 'Solo se pueden adjuntar contenidos que ya pertenecen al tema.'
                })

        title = attrs.get('title')
        if title is not None and not title.strip():
            raise serializers.ValidationError({'title': 'El titulo no puede estar vacio.'})
        return attrs

    def _sync_contents(self, entry, entry_contents):
        if entry_contents is None:
            return

        entry.entry_contents.all().delete()
        links = []
        for index, item in enumerate(entry_contents):
            content = item['content']
            links.append(TopicTimelineEntryContent(
                entry=entry,
                content=content,
                order=item.get('order', index),
                caption=item.get('caption') or '',
            ))
        if links:
            TopicTimelineEntryContent.objects.bulk_create(links)

    def create(self, validated_data):
        entry_contents = validated_data.pop('entry_contents', None)
        timeline = self.context['timeline']
        request = self.context.get('request')
        if 'order' not in validated_data:
            max_order = timeline.entries.aggregate(Max('order'))['order__max']
            validated_data['order'] = (max_order or 0) + 1
        entry = TopicTimelineEntry.objects.create(
            timeline=timeline,
            created_by=request.user if request and request.user.is_authenticated else None,
            updated_by=request.user if request and request.user.is_authenticated else None,
            **validated_data,
        )
        self._sync_contents(entry, entry_contents)
        return entry

    def update(self, instance, validated_data):
        entry_contents = validated_data.pop('entry_contents', None)
        request = self.context.get('request')
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        if request and request.user.is_authenticated:
            instance.updated_by = request.user
        instance.save()
        self._sync_contents(instance, entry_contents)
        return instance


class TopicTimelineSerializer(serializers.ModelSerializer):
    entries = serializers.SerializerMethodField()

    class Meta:
        model = TopicTimeline
        fields = ['id', 'topic', 'title', 'description', 'entries', 'created_by', 'created_at', 'updated_at']
        read_only_fields = ['topic', 'created_by', 'created_at', 'updated_at']

    def get_entries(self, timeline):
        from content.utils import sort_timeline_entries

        sorted_entries = sort_timeline_entries(list(timeline.entries.all()))
        return TopicTimelineEntrySerializer(
            sorted_entries,
            many=True,
            context=self.context,
        ).data


class TopicContentSerializer(serializers.ModelSerializer):
    topic_image = serializers.ImageField(max_length=None, allow_empty_file=True, required=False)
    contents = ContentWithSelectedProfileSerializer(many=True, read_only=True)

    class Meta:
        model = Topic
        fields = ['id', 'title', 'description', 'creator', 'topic_image', 'contents']
        read_only_fields = ['creator']

    def to_representation(self, instance):
        self.context['topic'] = instance
        ret = super().to_representation(instance)
        if instance.topic_image:
            url = build_media_url(instance.topic_image, self.context.get('request'))
            if url and getattr(instance, 'updated_at', None):
                sep = '&' if '?' in url else '?'
                ret['topic_image'] = f"{url}{sep}t={int(instance.updated_at.timestamp())}"
            else:
                ret['topic_image'] = url
        return ret


class TopicModeratorInvitationSerializer(serializers.ModelSerializer):
    invited_user = UserSerializer(read_only=True)
    invited_by = UserSerializer(read_only=True)
    topic = TopicBasicSerializer(read_only=True)
    
    class Meta:
        model = TopicModeratorInvitation
        fields = ['id', 'topic', 'invited_user', 'invited_by', 'status', 
                  'created_at', 'updated_at', 'message']


class PublicationSerializer(serializers.ModelSerializer):
    content_profile_id = serializers.PrimaryKeyRelatedField(
        queryset=ContentProfile.objects.all(),
        source='content_profile',
        required=False,
        allow_null=True
    )
    content = serializers.SerializerMethodField()
    user_id = serializers.IntegerField(read_only=True)
    username = serializers.CharField(source='user.username', read_only=True)
    content_profile = ContentProfileSerializer(read_only=True)
    vote_count = serializers.SerializerMethodField()
    user_vote = serializers.SerializerMethodField()
    
    class Meta:
        model = Publication
        fields = ['id', 'user_id', 'content_profile_id', 'content_profile', 'content', 'text_content', 'status', 'published_at', 'updated_at', 'username', 'vote_count', 'user_vote']
        read_only_fields = ['published_at', 'updated_at', 'user_id']

    def validate_content_profile_id(self, content_profile):
        if content_profile is None:
            return content_profile
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if user is None or not user.is_authenticated or content_profile.user_id != user.id:
            raise serializers.ValidationError(
                'Solo puede asociar un contenido de su propia biblioteca.'
            )
        return content_profile

    def get_content(self, instance):
        if not instance.content_profile or not instance.content_profile.content:
            return None
        
        # Use PreviewContentProfileSerializer for content since publications use preview mode
        serializer = PreviewContentProfileSerializer(
            instance.content_profile,
            context={'request': self.context.get('request')}
        )
        return serializer.data

    def get_vote_count(self, obj):
        return obj.vote_count

    def get_user_vote(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return 0
        return obj.get_user_vote(request.user)

    def create(self, validated_data):
        # Get the user from the request context
        request = self.context.get('request')
        user = request.user if request else None
        
        # Create the Publication
        publication = Publication.objects.create(
            user=user,
            content_profile=validated_data.get('content_profile'),
            text_content=validated_data.get('text_content'),
            status=validated_data.get('status', 'DRAFT')
        )
        return publication


class TopicIdTitleSerializer(serializers.ModelSerializer):
    topic_image = serializers.SerializerMethodField()
    
    class Meta:
        model = Topic
        fields = ['id', 'title', 'topic_image']
    
    def get_topic_image(self, obj):
        if obj.topic_image:
            url = build_media_url(obj.topic_image, self.context.get('request'))
            if url and getattr(obj, 'updated_at', None):
                sep = '&' if '?' in url else '?'
                return f"{url}{sep}t={int(obj.updated_at.timestamp())}"
            return url
        return None


class PublicationBasicSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='user.username', read_only=True)
    profile_picture = serializers.SerializerMethodField()
    
    class Meta:
        model = Publication
        fields = ['id', 'username', 'published_at', 'profile_picture']
    
    def get_profile_picture(self, obj):
        try:
            profile = obj.user.profile
            if profile.profile_picture:
                return build_media_url(profile.profile_picture, self.context.get('request'))
        except Exception:
            pass
        return None


class ContentReferencesSerializer(serializers.Serializer):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # Import here to avoid circular import
        from knowledge_paths.serializers import KnowledgePathBasicSerializer
        self.fields['knowledge_paths'] = KnowledgePathBasicSerializer(many=True)
        self.fields['topics'] = TopicIdTitleSerializer(many=True)
        self.fields['publications'] = PublicationBasicSerializer(many=True)


class SimpleContentSerializer(serializers.ModelSerializer):
    """
    Ultra-lightweight serializer specifically designed for ContentDisplay's "simple" mode.
    Only includes the absolute minimum data needed for basic display with icons.
    """
    url = serializers.SerializerMethodField()
    file_details = serializers.SerializerMethodField()
    has_transcript = serializers.SerializerMethodField()
    transcript_btc_anchored = serializers.SerializerMethodField()

    class Meta:
        model = Content
        fields = [
            'id', 'media_type', 'original_title', 'url', 'created_at', 'authored_on',
            'duration_ms',
            'has_spanish_subtitles', 'has_spanish_dubbing',
            'uploaded_by', 'file_details',
            'has_transcript', 'transcript_btc_anchored',
        ]

    def get_has_transcript(self, obj):
        return _content_has_transcript(obj)

    def get_transcript_btc_anchored(self, obj):
        return _content_transcript_btc_anchored(obj)

    def get_file_details(self, obj):
        if not self.context.get('collection_detail'):
            return None
        try:
            if hasattr(obj, 'file_details') and obj.file_details:
                return FileDetailsSerializer(obj.file_details, context=self.context).data
        except Exception as e:
            print(f"Error getting file_details in SimpleContentSerializer for content {obj.id}: {str(e)}")
        return None

    def get_url(self, obj):
        """Get URL for icon determination only"""
        try:
            return obj.url if obj.url else None
        except Exception as e:
            print(f"Error getting URL in SimpleContentSerializer for content {obj.id}: {str(e)}")
            return None


class SimpleContentProfileSerializer(serializers.ModelSerializer):
    """
    Lightweight ContentProfile serializer for library/collection cards.
    Includes thumbnails + nested content (with file_details when collection_detail).
    """
    content = SimpleContentSerializer(read_only=True)
    user = serializers.IntegerField(source='user_id', read_only=True)

    class Meta:
        model = ContentProfile
        fields = [
            'id',
            'title',
            'author',
            'personal_note',
            'thumbnail',
            'thumbnail_preview',
            'content',
            'user',
            'created_at',
        ]

    def to_representation(self, instance):
        try:
            data = super().to_representation(instance)
            # Ensure title falls back to original_title if not set
            if not data['title'] and data['content'] and data['content']['original_title']:
                data['title'] = data['content']['original_title']
            request = self.context.get('request')
            thumb, preview = _content_profile_thumbnail_urls(instance, request)
            data['thumbnail'] = thumb
            data['thumbnail_preview'] = preview
            return data
        except Exception as e:
            print(f"Error in SimpleContentProfileSerializer for profile {instance.id}: {str(e)}")
            # Return a minimal valid structure instead of failing
            return {
                'id': instance.id,
                'title': getattr(instance, 'title', 'Untitled'),
                'author': getattr(instance, 'author', ''),
                'personal_note': getattr(instance, 'personal_note', None),
                'thumbnail': None,
                'thumbnail_preview': None,
                'user': getattr(instance, 'user_id', None),
                'created_at': (
                    instance.created_at.isoformat()
                    if getattr(instance, 'created_at', None)
                    else None
                ),
                'content': {
                    'id': getattr(instance.content, 'id', None) if instance.content else None,
                    'media_type': getattr(instance.content, 'media_type', 'TEXT') if instance.content else 'TEXT',
                    'original_title': getattr(instance.content, 'original_title', 'Untitled') if instance.content else 'Untitled',
                    'url': getattr(instance.content, 'url', None) if instance.content else None,
                    'created_at': (
                        instance.content.created_at.isoformat()
                        if instance.content and instance.content.created_at
                        else None
                    ),
                    'authored_on': (
                        instance.content.authored_on.isoformat()
                        if instance.content and instance.content.authored_on
                        else None
                    ),
                    'duration_ms': (
                        instance.content.duration_ms
                        if instance.content
                        else None
                    ),
                }
            }


class PreviewContentSerializer(serializers.ModelSerializer):
    """
    Medium-weight serializer for ContentDisplay's "preview" mode.
    Includes file details, favicon, and Open Graph metadata but excludes vote data.
    """
    file_details = serializers.SerializerMethodField()
    url = serializers.SerializerMethodField()
    favicon = serializers.SerializerMethodField()
    has_file_available = serializers.SerializerMethodField()
    is_original_uploader = serializers.SerializerMethodField()
    can_suggest_file = serializers.SerializerMethodField()
    has_transcript = serializers.SerializerMethodField()
    transcript_btc_anchored = serializers.SerializerMethodField()

    class Meta:
        model = Content
        fields = [
            'id', 'media_type', 'file_details', 'original_title',
            'original_author', 'uploaded_by', 'url', 'created_at', 'authored_on',
            'duration_ms',
            'has_spanish_subtitles', 'has_spanish_dubbing',
            'favicon', 'has_file_available', 'is_original_uploader', 'can_suggest_file',
            'has_transcript', 'transcript_btc_anchored',
        ]

    def get_has_transcript(self, obj):
        return _content_has_transcript(obj)

    def get_transcript_btc_anchored(self, obj):
        return _content_transcript_btc_anchored(obj)
    
    def get_file_details(self, obj):
        try:
            if hasattr(obj, 'file_details') and obj.file_details:
                fd = obj.file_details
                url = _content_file_url(fd.file, self.context)
                return {
                    'file': url,
                    'url': url,
                    'file_size': fd.file_size,
                    'uploaded_at': fd.uploaded_at,
                    'og_description': fd.og_description,
                    'og_image': fd.og_image,
                    'og_type': fd.og_type,
                    'og_site_name': fd.og_site_name
                }
            return None
        except Exception as e:
            print(f"Error serializing file_details for content {obj.id}: {str(e)}")
            return None
    
    def get_url(self, obj):
        try:
            # Only return the content URL, don't fall back to file_details
            return obj.url if obj.url else None
        except Exception as e:
            print(f"Error getting URL for content {obj.id}: {str(e)}")
            return None

    def get_favicon(self, obj):
        """Get favicon URL for URL-based content"""
        try:
            if not obj.url or obj.media_type != 'TEXT':
                return None
                
            # Special cases for known platforms
            if 'youtube.com' in obj.url or 'youtu.be' in obj.url:
                return 'https://www.youtube.com/favicon.ico'
            if 'medium.com' in obj.url:
                return 'https://medium.com/favicon.ico'
            if 'patreon.com' in obj.url:
                return 'https://www.patreon.com/favicon.ico'
                
            # Get from Open Graph metadata if available
            if hasattr(obj, 'file_details') and obj.file_details and obj.file_details.og_site_name:
                try:
                    from urllib.parse import urlparse
                    hostname = urlparse(obj.url).hostname
                    return f'https://{hostname}/favicon.ico'
                except:
                    pass
            return None
        except Content.file_details.RelatedObjectDoesNotExist:
            # If no file_details exist but we have a URL, try to get favicon from URL
            if obj.url:
                try:
                    from urllib.parse import urlparse
                    hostname = urlparse(obj.url).hostname
                    return f'https://{hostname}/favicon.ico'
                except:
                    pass
            return None

    def _has_file(self, obj):
        return bool(getattr(getattr(obj, 'file_details', None), 'file', None))

    def get_has_file_available(self, obj):
        return self._has_file(obj)

    def get_is_original_uploader(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False
        return bool(obj.uploaded_by_id and obj.uploaded_by_id == request.user.id)

    def get_can_suggest_file(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False
        if not obj.url:
            return False
        if self._has_file(obj):
            return False
        return bool(obj.uploaded_by_id and obj.uploaded_by_id != request.user.id)


class PreviewContentProfileSerializer(serializers.ModelSerializer):
    """
    Medium-weight serializer for ContentProfile when used with ContentDisplay's "preview" mode.
    Includes file details, favicon, and Open Graph metadata but excludes vote data and heavy metadata.
    """
    content = PreviewContentSerializer(read_only=True)
    thumbnail = serializers.ImageField(required=False, allow_null=True)
    thumbnail_preview = serializers.ImageField(read_only=True, required=False)

    class Meta:
        model = ContentProfile
        fields = [
            'id', 'title', 'author', 'personal_note', 'thumbnail', 'thumbnail_preview',
            'content', 'created_at', 'updated_at',
        ]

    def to_representation(self, instance):
        try:
            data = super().to_representation(instance)

            request = self.context.get('request')
            thumb, preview = _content_profile_thumbnail_urls(instance, request)
            data['thumbnail'] = thumb
            data['thumbnail_preview'] = preview

            # Ensure title falls back to original_title if not set
            if not data['title'] and data['content'] and data['content']['original_title']:
                data['title'] = data['content']['original_title']
            return data
        except Exception as e:
            print(f"Error in PreviewContentProfileSerializer for profile {instance.id}: {str(e)}")
            # Return a minimal valid structure instead of failing
            return {
                'id': instance.id,
                'title': getattr(instance, 'title', 'Untitled'),
                'author': getattr(instance, 'author', ''),
                'personal_note': getattr(instance, 'personal_note', ''),
                'thumbnail': None,
                'thumbnail_preview': None,
                'content': {
                    'id': getattr(instance.content, 'id', None) if instance.content else None,
                    'media_type': getattr(instance.content, 'media_type', 'TEXT') if instance.content else 'TEXT',
                    'original_title': getattr(instance.content, 'original_title', 'Untitled') if instance.content else 'Untitled',
                    'original_author': getattr(instance.content, 'original_author', '') if instance.content else '',
                    'url': getattr(instance.content, 'url', None) if instance.content else None,
                    'created_at': (
                        instance.content.created_at.isoformat()
                        if instance.content and getattr(instance.content, 'created_at', None)
                        else None
                    ),
                    'file_details': None,  # Will be populated by PreviewContentSerializer if available
                    'favicon': None  # Will be populated by PreviewContentSerializer if available
                }
            }


class ContentSuggestionSerializer(serializers.ModelSerializer):
    suggested_by = UserSerializer(read_only=True)
    reviewed_by = UserSerializer(read_only=True)
    topic = TopicBasicSerializer(read_only=True)
    content = ContentSerializer(read_only=True)
    content_profile = serializers.SerializerMethodField()
    vote_count = serializers.SerializerMethodField()
    user_vote = serializers.SerializerMethodField()
    
    class Meta:
        model = ContentSuggestion
        fields = ['id', 'topic', 'content', 'content_profile', 'suggested_by', 
                  'reviewed_by', 'status', 'message', 'rejection_reason', 
                  'is_duplicate', 'created_at', 'updated_at', 'reviewed_at',
                  'vote_count', 'user_vote']
    
    def get_content_profile(self, obj):
        """Get the content profile for the suggested_by user. If not found, fallback to topic creator's profile."""
        try:
            request = self.context.get('request')
            
            # First, try to get the suggested_by user's profile for this content
            if obj.suggested_by:
                try:
                    return SimpleContentProfileSerializer(
                        ContentProfile.objects.get(content=obj.content, user=obj.suggested_by),
                        context=self.context
                    ).data
                except ContentProfile.DoesNotExist:
                    pass
            
            # Fallback to topic creator's profile
            if obj.topic.creator:
                try:
                    return SimpleContentProfileSerializer(
                        ContentProfile.objects.get(content=obj.content, user=obj.topic.creator),
                        context=self.context
                    ).data
                except ContentProfile.DoesNotExist:
                    pass
            
            return None
        except Exception as e:
            return None
    
    def get_vote_count(self, obj):
        """Get the vote count for this content suggestion. Votes are not topic-specific."""
        from django.contrib.contenttypes.models import ContentType
        from votes.models import VoteCount
        
        content_type = ContentType.objects.get_for_model(ContentSuggestion)
        vote_count_obj = VoteCount.objects.filter(
            content_type=content_type,
            object_id=obj.id,
            topic__isnull=True  # Suggestions votes are not topic-specific
        ).first()
        
        return vote_count_obj.vote_count if vote_count_obj else 0
    
    def get_user_vote(self, obj):
        """Get the user's vote for this content suggestion. Votes are not topic-specific."""
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return 0
        
        from django.contrib.contenttypes.models import ContentType
        from votes.models import Vote
        
        content_type = ContentType.objects.get_for_model(ContentSuggestion)
        vote = Vote.objects.filter(
            user=request.user,
            content_type=content_type,
            object_id=obj.id,
            topic__isnull=True  # Suggestions votes are not topic-specific
        ).first()
        
        return vote.value if vote else 0


class TopicTimelineEntrySuggestionContentSerializer(serializers.ModelSerializer):
    content = ContentSerializer(read_only=True)
    content_id = serializers.PrimaryKeyRelatedField(
        queryset=Content.objects.all(),
        source='content',
        write_only=True,
    )
    is_in_topic = serializers.SerializerMethodField()

    class Meta:
        model = TopicTimelineEntrySuggestionContent
        fields = ['id', 'content', 'content_id', 'order', 'caption', 'is_in_topic']

    def get_is_in_topic(self, obj):
        topic_content_ids = self.context.get('topic_content_ids')
        if topic_content_ids is not None:
            return obj.content_id in topic_content_ids
        topic = self.context.get('topic')
        if topic is not None:
            return topic.contents.filter(pk=obj.content_id).exists()
        suggestion = getattr(obj, 'suggestion', None)
        if suggestion is not None:
            return suggestion.topic.contents.filter(pk=obj.content_id).exists()
        return False


class TopicTimelineEntrySuggestionSerializer(serializers.ModelSerializer):
    suggested_by = UserSerializer(read_only=True)
    reviewed_by = UserSerializer(read_only=True)
    topic = TopicBasicSerializer(read_only=True)
    contents = TopicTimelineEntrySuggestionContentSerializer(
        source='suggested_contents',
        many=True,
        required=False,
    )
    accepted_entry = serializers.PrimaryKeyRelatedField(read_only=True, allow_null=True)

    class Meta:
        model = TopicTimelineEntrySuggestion
        fields = [
            'id',
            'topic',
            'suggested_by',
            'reviewed_by',
            'title',
            'description',
            'start_date',
            'end_date',
            'message',
            'rejection_reason',
            'status',
            'is_duplicate',
            'accepted_entry',
            'contents',
            'created_at',
            'updated_at',
            'reviewed_at',
        ]
        read_only_fields = [
            'suggested_by',
            'reviewed_by',
            'status',
            'rejection_reason',
            'is_duplicate',
            'accepted_entry',
            'reviewed_at',
            'created_at',
            'updated_at',
        ]

    def validate(self, attrs):
        start_date = attrs.get('start_date')
        end_date = attrs.get('end_date')
        if start_date and end_date and end_date < start_date:
            raise serializers.ValidationError({
                'end_date': 'La fecha final no puede ser anterior a la fecha inicial.',
            })

        title = attrs.get('title', '')
        if not str(title).strip():
            raise serializers.ValidationError({'title': 'El titulo no puede estar vacio.'})
        return attrs

    def create(self, validated_data):
        from content.utils import (
            timeline_entry_suggestion_is_duplicate,
            validate_timeline_entry_suggestion_contents,
        )

        suggested_contents = validated_data.pop('suggested_contents', [])
        topic = self.context['topic']
        request = self.context['request']
        user = request.user

        if topic.is_moderator_or_creator(user):
            raise serializers.ValidationError({
                'error': 'Los moderadores y el creador del tema no pueden sugerir entradas de linea de tiempo.',
            })

        pending_exists = TopicTimelineEntrySuggestion.objects.filter(
            topic=topic,
            suggested_by=user,
            title__iexact=validated_data['title'].strip(),
            status='PENDING',
        ).exists()
        if pending_exists:
            raise serializers.ValidationError({
                'title': 'Ya tienes una sugerencia pendiente con este titulo para este tema.',
            })

        contents_payload = [
            {
                'content_id': item['content'].id,
                'order': item.get('order'),
                'caption': item.get('caption') or '',
            }
            for item in suggested_contents
        ]
        try:
            normalized_contents = validate_timeline_entry_suggestion_contents(
                topic,
                user,
                contents_payload,
            )
        except ValueError as exc:
            raise serializers.ValidationError(exc.args[0]) from exc

        suggestion = TopicTimelineEntrySuggestion.objects.create(
            topic=topic,
            suggested_by=user,
            is_duplicate=timeline_entry_suggestion_is_duplicate(
                topic,
                validated_data['title'],
                validated_data.get('start_date'),
                validated_data.get('end_date'),
            ),
            **validated_data,
        )

        links = []
        for index, item in enumerate(normalized_contents):
            links.append(TopicTimelineEntrySuggestionContent(
                suggestion=suggestion,
                content_id=item['content_id'],
                order=item.get('order', index + 1),
                caption=item.get('caption') or '',
            ))
        if links:
            TopicTimelineEntrySuggestionContent.objects.bulk_create(links)

        return suggestion


class TopicTimelineEntryBriefSerializer(serializers.ModelSerializer):
    class Meta:
        model = TopicTimelineEntry
        fields = ['id', 'title', 'description', 'start_date', 'end_date']


class TopicTimelineEntryContentSuggestionSerializer(serializers.ModelSerializer):
    suggested_by = UserSerializer(read_only=True)
    reviewed_by = UserSerializer(read_only=True)
    topic = TopicBasicSerializer(read_only=True)
    entry = TopicTimelineEntryBriefSerializer(read_only=True)
    content = ContentSerializer(read_only=True)
    content_id = serializers.PrimaryKeyRelatedField(
        queryset=Content.objects.all(),
        source='content',
        write_only=True,
    )
    is_in_topic = serializers.SerializerMethodField()

    class Meta:
        model = TopicTimelineEntryContentSuggestion
        fields = [
            'id',
            'topic',
            'entry',
            'content',
            'content_id',
            'suggested_by',
            'reviewed_by',
            'message',
            'rejection_reason',
            'status',
            'is_duplicate',
            'is_in_topic',
            'created_at',
            'updated_at',
            'reviewed_at',
        ]
        read_only_fields = [
            'suggested_by',
            'reviewed_by',
            'status',
            'rejection_reason',
            'is_duplicate',
            'reviewed_at',
            'created_at',
            'updated_at',
        ]

    def get_is_in_topic(self, obj):
        topic_content_ids = self.context.get('topic_content_ids')
        if topic_content_ids is not None:
            return obj.content_id in topic_content_ids
        return obj.topic.contents.filter(pk=obj.content_id).exists()

    def create(self, validated_data):
        from content.utils import (
            timeline_entry_content_suggestion_is_duplicate,
            validate_timeline_entry_content_suggestion_content,
        )

        topic = self.context['topic']
        entry = self.context['entry']
        request = self.context['request']
        user = request.user
        content = validated_data['content']

        if topic.is_moderator_or_creator(user):
            raise serializers.ValidationError({
                'error': 'Los moderadores y el creador del tema no pueden sugerir contenidos para entradas.',
            })

        if entry.timeline.topic_id != topic.id:
            raise serializers.ValidationError({
                'entry': 'La entrada no pertenece a este tema.',
            })

        try:
            validate_timeline_entry_content_suggestion_content(topic, user, content)
        except ValueError as exc:
            raise serializers.ValidationError(exc.args[0]) from exc

        pending_exists = TopicTimelineEntryContentSuggestion.objects.filter(
            entry=entry,
            content=content,
            suggested_by=user,
            status='PENDING',
        ).exists()
        if pending_exists:
            raise serializers.ValidationError({
                'content_id': 'Ya tienes una sugerencia pendiente para este contenido en esta entrada.',
            })

        return TopicTimelineEntryContentSuggestion.objects.create(
            topic=topic,
            entry=entry,
            content=content,
            suggested_by=user,
            message=(validated_data.get('message') or '').strip(),
            is_duplicate=timeline_entry_content_suggestion_is_duplicate(entry, content),
        )


class FileSuggestionSerializer(serializers.ModelSerializer):
    suggested_by = UserSerializer(read_only=True)
    reviewed_by = UserSerializer(read_only=True)
    file = serializers.SerializerMethodField()

    class Meta:
        model = FileSuggestion
        fields = [
            'id', 'content', 'suggested_by', 'reviewed_by', 'status',
            'file', 'file_size', 'message', 'rejection_reason',
            'created_at', 'updated_at', 'reviewed_at'
        ]
        read_only_fields = [
            'id', 'content', 'suggested_by', 'reviewed_by', 'status',
            'file_size', 'created_at', 'updated_at', 'reviewed_at'
        ]

    def get_file(self, obj):
        return build_media_url(obj.file, self.context.get('request')) if obj.file else None


class ContentTranscriptIngestSerializer(serializers.Serializer):
    parsed_plain = serializers.CharField(required=False, allow_blank=True, default='')
    processed_plain = serializers.CharField(required=False, allow_blank=True, default='')
    obsidian_markdown = serializers.CharField(required=False, allow_blank=True, default='')
    source_subtitles = serializers.CharField(required=False, allow_blank=True, default='')
    format = serializers.ChoiceField(choices=ContentTranscript.FORMAT_CHOICES, default='SRT')
    language = serializers.CharField(max_length=10, required=False, allow_blank=True, default='')

    def validate(self, attrs):
        has_artifact = any(
            (attrs.get(field) or '').strip()
            for field in ('parsed_plain', 'processed_plain', 'obsidian_markdown')
        )
        if not has_artifact:
            raise serializers.ValidationError(
                'Debe enviar al menos uno de: parsed_plain, processed_plain, obsidian_markdown.'
            )
        return attrs


class ContentTranscriptTextHashSerializer(serializers.Serializer):
    """External worker (Vincent) supplies a SHA-256 of locally hashed transcript text."""

    text_hash = serializers.RegexField(
        regex=r'^[0-9a-fA-F]{64}$',
        help_text='SHA-256 hex digest (same algorithm as ContentTranscript.text_hash).',
    )
    plain_text = serializers.CharField(
        required=False,
        allow_blank=False,
        help_text=(
            'Exact text that was hashed (before or after NFC/whitespace normalize). '
            'Required when the DB copy was SQL_ASCII-degraded and no longer matches '
            'the worker hash. When omitted, Sophia verifies against stored artifacts.'
        ),
    )

    def validate_text_hash(self, value):
        return value.lower()


class ContentTranscriptPublicSerializer(serializers.ModelSerializer):
    """User-facing transcript payload for content detail pages."""

    text = serializers.SerializerMethodField()
    segment_count = serializers.SerializerMethodField()

    class Meta:
        model = ContentTranscript
        fields = [
            'language',
            'format',
            'text_length',
            'text_hash',
            'text',
            'segments',
            'segment_count',
            'updated_at',
        ]

    def get_text(self, obj):
        from content.transcript_utils import resolve_public_transcript_text

        # Exact string hashed into text_hash (NFC + collapsed whitespace).
        return resolve_public_transcript_text(obj)

    def get_segment_count(self, obj):
        return len(obj.segments or [])


class ContentTranscriptIngestSummarySerializer(serializers.ModelSerializer):
    segment_count = serializers.SerializerMethodField()
    has_parsed_plain = serializers.SerializerMethodField()
    has_processed_plain = serializers.SerializerMethodField()
    has_obsidian_markdown = serializers.SerializerMethodField()
    has_hash_plain_text = serializers.SerializerMethodField()

    class Meta:
        model = ContentTranscript
        fields = [
            'format',
            'language',
            'text_length',
            'text_hash',
            'text_hash_locked',
            'has_hash_plain_text',
            'segment_count',
            'has_parsed_plain',
            'has_processed_plain',
            'has_obsidian_markdown',
            'obsidian_frontmatter',
            'created_at',
            'updated_at',
        ]

    def get_segment_count(self, obj):
        return len(obj.segments or [])

    def get_has_parsed_plain(self, obj):
        return bool((obj.parsed_plain or '').strip())

    def get_has_processed_plain(self, obj):
        return bool((obj.processed_plain or '').strip())

    def get_has_obsidian_markdown(self, obj):
        return bool((obj.obsidian_markdown or '').strip())

    def get_has_hash_plain_text(self, obj):
        return bool((obj.hash_plain_text or '').strip())


class ContentTranscriptQueueItemSerializer(serializers.ModelSerializer):
    """Manifest row for an external transcript worker (S3 key + optional YouTube URL)."""

    has_file = serializers.SerializerMethodField()
    file_key = serializers.SerializerMethodField()
    file_size = serializers.SerializerMethodField()
    is_youtube = serializers.SerializerMethodField()
    youtube_video_id = serializers.SerializerMethodField()
    has_transcript = serializers.SerializerMethodField()
    generation_funded = serializers.SerializerMethodField()

    class Meta:
        model = Content
        fields = [
            'id',
            'media_type',
            'original_title',
            'original_author',
            'url',
            'is_youtube',
            'youtube_video_id',
            'has_file',
            'file_key',
            'file_size',
            'has_spanish_subtitles',
            'has_spanish_dubbing',
            'has_transcript',
            'generation_funded',
            'created_at',
        ]

    def _file_details(self, obj):
        return getattr(obj, 'file_details', None)

    def get_has_file(self, obj):
        file_details = self._file_details(obj)
        return bool(file_details and file_details.file)

    def get_file_key(self, obj):
        file_details = self._file_details(obj)
        if not file_details or not file_details.file:
            return None
        return file_details.file.name

    def get_file_size(self, obj):
        file_details = self._file_details(obj)
        if not file_details:
            return None
        return file_details.file_size

    def get_is_youtube(self, obj):
        from content.youtube_migration_utils import is_youtube_url
        return is_youtube_url(obj.url)

    def get_youtube_video_id(self, obj):
        from content.youtube_migration_utils import extract_youtube_video_id
        return extract_youtube_video_id(obj.url) if obj.url else None

    def get_has_transcript(self, obj):
        # OneToOne: select_related('transcript') leaves a reverse cache; missing row raises.
        try:
            return obj.transcript is not None
        except ContentTranscript.DoesNotExist:
            return False

    def get_generation_funded(self, obj):
        annotated = getattr(obj, 'generation_funded', None)
        if annotated is not None and not callable(annotated):
            return bool(annotated)
        from content.models import TranscriptGenerationRequest
        return TranscriptGenerationRequest.objects.filter(
            content=obj,
            status=TranscriptGenerationRequest.STATUS_QUEUED,
        ).exists()


class ContentEmbeddingTopicRefSerializer(serializers.ModelSerializer):
    """Minimal topic identity for embed workers writing Qdrant payloads."""

    class Meta:
        model = Topic
        fields = ['id', 'title']


class ContentEmbeddingQueueItemSerializer(ContentTranscriptQueueItemSerializer):
    """Manifest row for an external embed worker."""

    topics = ContentEmbeddingTopicRefSerializer(many=True, read_only=True)
    text_hash = serializers.SerializerMethodField()
    text_length = serializers.SerializerMethodField()
    language = serializers.SerializerMethodField()
    embedding_status = serializers.SerializerMethodField()
    embedding_model = serializers.SerializerMethodField()
    embedding_dims = serializers.SerializerMethodField()
    chunk_count = serializers.SerializerMethodField()
    embedded_text_hash = serializers.SerializerMethodField()
    embedded_at = serializers.SerializerMethodField()
    topic_ids = serializers.SerializerMethodField()

    class Meta(ContentTranscriptQueueItemSerializer.Meta):
        fields = ContentTranscriptQueueItemSerializer.Meta.fields + [
            'topics',
            'text_hash',
            'text_length',
            'language',
            'embedding_status',
            'embedding_model',
            'embedding_dims',
            'chunk_count',
            'embedded_text_hash',
            'embedded_at',
            'topic_ids',
        ]

    def _transcript(self, obj):
        try:
            return obj.transcript
        except ContentTranscript.DoesNotExist:
            return None

    def _embedding(self, obj):
        try:
            return obj.embedding
        except ContentEmbedding.DoesNotExist:
            return None

    def get_text_hash(self, obj):
        transcript = self._transcript(obj)
        return transcript.text_hash if transcript else None

    def get_text_length(self, obj):
        transcript = self._transcript(obj)
        return transcript.text_length if transcript else None

    def get_language(self, obj):
        transcript = self._transcript(obj)
        return (transcript.language or '') if transcript else ''

    def get_embedding_status(self, obj):
        embedding = self._embedding(obj)
        return embedding.status if embedding else None

    def get_embedding_model(self, obj):
        embedding = self._embedding(obj)
        return (embedding.model or '') if embedding else ''

    def get_embedding_dims(self, obj):
        embedding = self._embedding(obj)
        return embedding.dims if embedding else None

    def get_chunk_count(self, obj):
        embedding = self._embedding(obj)
        return embedding.chunk_count if embedding else None

    def get_embedded_text_hash(self, obj):
        embedding = self._embedding(obj)
        return embedding.source_hash if embedding else None

    def get_embedded_at(self, obj):
        embedding = self._embedding(obj)
        return embedding.embedded_at if embedding else None

    def get_topic_ids(self, obj):
        if hasattr(obj, '_prefetched_objects_cache') and 'topics' in obj._prefetched_objects_cache:
            return [topic.id for topic in obj.topics.all()]
        return list(obj.topics.values_list('id', flat=True))


class ContentEmbeddingIngestDetailSerializer(ContentTranscriptIngestSummarySerializer):
    """Transcript summary + index text for embed workers (detail GET only)."""

    index_text = serializers.SerializerMethodField()
    topic_ids = serializers.SerializerMethodField()

    class Meta(ContentTranscriptIngestSummarySerializer.Meta):
        fields = ContentTranscriptIngestSummarySerializer.Meta.fields + [
            'index_text',
            'topic_ids',
        ]

    def get_index_text(self, obj):
        from content.transcript_utils import resolve_hash_source_text

        return resolve_hash_source_text(obj)

    def get_topic_ids(self, obj):
        content = getattr(obj, 'content', None)
        if content is None:
            return []
        if hasattr(content, '_prefetched_objects_cache') and 'topics' in content._prefetched_objects_cache:
            return [topic.id for topic in content.topics.all()]
        return list(content.topics.values_list('id', flat=True))


class ContentEmbeddingTopicQueueItemSerializer(serializers.ModelSerializer):
    """Topic with contents matching the embedding status filter."""

    matching_count = serializers.IntegerField(read_only=True)
    status_counts = serializers.SerializerMethodField()

    class Meta:
        model = Topic
        fields = [
            'id',
            'title',
            'is_public',
            'chat_enabled',
            'matching_count',
            'status_counts',
        ]

    def get_status_counts(self, obj):
        return {
            'pending': getattr(obj, 'pending_count', 0) or 0,
            'stale': getattr(obj, 'stale_count', 0) or 0,
            'failed': getattr(obj, 'failed_count', 0) or 0,
            'indexed': getattr(obj, 'indexed_count', 0) or 0,
            'skipped': getattr(obj, 'skipped_count', 0) or 0,
        }


class KnowledgePathIngestNodeSerializer(serializers.Serializer):
    """One ordered node for Vincent knowledge-path detail (transcript/embedding state)."""

    id = serializers.IntegerField()
    node_id = serializers.CharField()
    title = serializers.CharField()
    description = serializers.CharField(allow_blank=True)
    order = serializers.IntegerField()
    position = serializers.IntegerField()
    media_type = serializers.CharField()
    estimated_minutes = serializers.IntegerField(allow_null=True)
    content_profile_id = serializers.IntegerField(allow_null=True)
    content = ContentEmbeddingQueueItemSerializer(allow_null=True)
    has_certified_text = serializers.BooleanField()


class KnowledgePathIngestDetailSerializer(serializers.Serializer):
    """Knowledge-path detail for Vincent (machine-to-machine)."""

    id = serializers.IntegerField()
    knowledge_path_id = serializers.CharField()
    title = serializers.CharField()
    description = serializers.CharField(allow_blank=True, allow_null=True)
    author_id = serializers.IntegerField(allow_null=True)
    author_username = serializers.CharField(allow_blank=True)
    is_visible = serializers.BooleanField()
    created_at = serializers.DateTimeField()
    updated_at = serializers.DateTimeField()
    nodes = KnowledgePathIngestNodeSerializer(many=True)
    summary = serializers.DictField()


class TopicChatRequestSerializer(serializers.Serializer):
    """Body for POST /api/content/topics/{id}/chat/ (one independent consultation)."""

    message = serializers.CharField(min_length=1, max_length=4000)
    content_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        allow_empty=False,
        min_length=1,
        max_length=1,
        help_text=(
            'Exactly one indexed content ID in the topic. '
            'The consultation uses only that transcript.'
        ),
        error_messages={
            'required': 'Elige un contenido para la consulta.',
            'empty': 'Elige un contenido para la consulta.',
            'min_length': 'Elige un contenido para la consulta.',
            'max_length': 'Elige un solo contenido para la consulta.',
        },
    )

    def validate_message(self, value):
        cleaned = (value or '').strip()
        if not cleaned:
            raise serializers.ValidationError('El mensaje no puede estar vacío.')
        return cleaned

    def validate_content_ids(self, value):
        # Deduplicate while preserving order.
        seen = set()
        ordered = []
        for cid in value:
            if cid in seen:
                continue
            seen.add(cid)
            ordered.append(cid)
        return ordered


class TopicChatSourceSerializer(serializers.Serializer):
    """One indexed content available for Consultas selection."""

    content_id = serializers.IntegerField()
    title = serializers.CharField()
    media_type = serializers.CharField()
    original_author = serializers.CharField(allow_blank=True)
    chunk_count = serializers.IntegerField(allow_null=True)
    embedded_at = serializers.DateTimeField(allow_null=True)


def _pinned_content_ids(obj):
    return [pin.content_id for pin in obj.pins.all()]


class TopicChatQueryListSerializer(serializers.ModelSerializer):
    question_preview = serializers.SerializerMethodField()
    pinned_content_ids = serializers.SerializerMethodField()

    class Meta:
        model = TopicChatQuery
        fields = [
            'id',
            'topic_id',
            'question_preview',
            'selected_content_ids',
            'pinned_content_ids',
            'created_at',
        ]

    def get_question_preview(self, obj):
        text = (obj.question or '').strip()
        if len(text) <= 120:
            return text
        return text[:117] + '…'

    def get_pinned_content_ids(self, obj):
        return _pinned_content_ids(obj)


class TopicChatQuerySerializer(serializers.ModelSerializer):
    pinned_content_ids = serializers.SerializerMethodField()

    class Meta:
        model = TopicChatQuery
        fields = [
            'id',
            'topic_id',
            'question',
            'answer',
            'sources',
            'retrieved_chunk_count',
            'used_chunk_count',
            'selected_content_ids',
            'pinned_content_ids',
            'created_at',
        ]
        read_only_fields = fields

    def get_pinned_content_ids(self, obj):
        return _pinned_content_ids(obj)


class TopicChatPinRequestSerializer(serializers.Serializer):
    """Body for POST …/chat/queries/{id}/pins/. Replaces the consultation's pin set."""

    content_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        allow_empty=False,
        max_length=100,
    )

    def validate_content_ids(self, value):
        seen = set()
        ordered = []
        for cid in value:
            if cid in seen:
                continue
            seen.add(cid)
            ordered.append(cid)
        return ordered


class TopicChatPublicQuerySerializer(serializers.Serializer):
    """A consultation that is pinned to at least one text."""

    id = serializers.IntegerField()
    topic_id = serializers.IntegerField()
    author_id = serializers.IntegerField(source='user_id')
    author_username = serializers.CharField(source='user.username')
    question = serializers.CharField()
    answer = serializers.CharField()
    sources = serializers.JSONField()
    selected_content_ids = serializers.JSONField()
    pinned_content_ids = serializers.SerializerMethodField()
    pinned_at = serializers.DateTimeField(allow_null=True)
    vote_count = serializers.IntegerField()
    user_vote = serializers.IntegerField()
    can_unpin = serializers.SerializerMethodField()

    def get_pinned_content_ids(self, obj):
        return _pinned_content_ids(obj)

    def get_can_unpin(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if user is None or not user.is_authenticated:
            return False
        if obj.user_id == user.id or user.is_staff:
            return True
        topic = obj.topic
        return topic.is_moderator_or_creator(user)


class ContentEmbeddingAckSerializer(serializers.Serializer):
    """Worker ack after upserting (or failing to upsert) vectors externally."""

    status = serializers.ChoiceField(
        choices=[
            ContentEmbedding.EMBEDDING_STATUS_INDEXED,
            ContentEmbedding.EMBEDDING_STATUS_FAILED,
            ContentEmbedding.EMBEDDING_STATUS_SKIPPED,
        ]
    )
    embedded_text_hash = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=64,
        help_text='Must match current ContentTranscript.text_hash when status=indexed '
                  '(omit to use the current hash). Alias of source_hash.',
    )
    source_hash = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=64,
        help_text='Hash of the indexed source (alias: embedded_text_hash). '
                  'Defaults to ContentTranscript.text_hash for VIDEO/AUDIO/TEXT.',
    )
    embedding_model = serializers.CharField(required=False, allow_blank=True, max_length=64)
    embedding_dims = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    chunk_count = serializers.IntegerField(required=False, allow_null=True, min_value=0)
    embedded_at = serializers.DateTimeField(required=False, allow_null=True)
    embedding_error = serializers.CharField(required=False, allow_blank=True)

    def validate(self, attrs):
        if attrs.get('status') == ContentEmbedding.EMBEDDING_STATUS_INDEXED:
            if attrs.get('embedding_dims') is None:
                raise serializers.ValidationError({
                    'embedding_dims': 'Requerido cuando status=indexed.',
                })
            if attrs.get('chunk_count') is None:
                raise serializers.ValidationError({
                    'chunk_count': 'Requerido cuando status=indexed.',
                })
            if not (attrs.get('embedding_model') or '').strip():
                raise serializers.ValidationError({
                    'embedding_model': 'Requerido cuando status=indexed.',
                })
        if attrs.get('status') == ContentEmbedding.EMBEDDING_STATUS_FAILED:
            if not (attrs.get('embedding_error') or '').strip():
                raise serializers.ValidationError({
                    'embedding_error': 'Requerido cuando status=failed.',
                })
        return attrs


class TopicCreationRequestSerializer(serializers.ModelSerializer):
    requested_by = UserSerializer(read_only=True)
    reviewed_by = UserSerializer(read_only=True)
    topic_id = serializers.IntegerField(source='topic.id', read_only=True, allow_null=True)

    class Meta:
        model = TopicCreationRequest
        fields = [
            'id',
            'requested_by',
            'proposed_title',
            'proposed_description',
            'approved_title',
            'approved_description',
            'status',
            'rejection_reason',
            'reviewed_by',
            'topic_id',
            'created_at',
            'updated_at',
            'reviewed_at',
        ]
        read_only_fields = fields


class TopicCreationRequestCreateSerializer(serializers.ModelSerializer):
    proposed_title = serializers.CharField(max_length=200, required=True)

    class Meta:
        model = TopicCreationRequest
        fields = ['proposed_title', 'proposed_description']

    def validate_proposed_title(self, value):
        if not value or not value.strip():
            raise serializers.ValidationError('El título no puede estar vacío.')
        return value.strip()


class TopicCreationRequestApproveSerializer(serializers.Serializer):
    approved_title = serializers.CharField(max_length=200)
    approved_description = serializers.CharField(required=False, allow_blank=True, default='')

    def validate_approved_title(self, value):
        if not value or not value.strip():
            raise serializers.ValidationError('El título aprobado no puede estar vacío.')
        return value.strip()


class TopicCreationRequestRejectSerializer(serializers.Serializer):
    rejection_reason = serializers.CharField(required=False, allow_blank=True, default='')


class TranscriptAnchorSerializer(serializers.ModelSerializer):
    matches_current_transcript = serializers.BooleanField(read_only=True)
    is_btc_confirmed = serializers.BooleanField(read_only=True)
    anchored_by_username = serializers.SerializerMethodField()

    class Meta:
        model = TranscriptAnchor
        fields = [
            'id',
            'content',
            'text_hash',
            'text_length',
            'certified_plain_text',
            'op_return_prefix',
            'btc_network',
            'btc_txid',
            'btc_op_return_hex',
            'btc_block_height',
            'btc_block_hash',
            'btc_confirmations',
            'btc_confirmed_at',
            'ipfs_cid',
            'status',
            'error_message',
            'anchored_by',
            'anchored_by_username',
            'matches_current_transcript',
            'is_btc_confirmed',
            'metadata',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields

    def get_anchored_by_username(self, obj):
        if obj.anchored_by_id and obj.anchored_by:
            return obj.anchored_by.username
        return None


class TranscriptAnchorCreateSerializer(serializers.Serializer):
    ipfs_cid = serializers.CharField(required=False, allow_blank=True, default='', max_length=128)
    btc_network = serializers.ChoiceField(
        choices=TranscriptAnchor.BTC_NETWORK_CHOICES,
        required=False,
        default=TranscriptAnchor.BTC_NETWORK_SIGNET,
    )
    op_return_prefix = serializers.CharField(
        required=False,
        allow_blank=False,
        max_length=16,
        default=TranscriptAnchor.DEFAULT_OP_RETURN_PREFIX,
    )


class TranscriptAnchorRequestSerializer(serializers.ModelSerializer):
    requester_username = serializers.SerializerMethodField()
    content_title = serializers.SerializerMethodField()

    class Meta:
        model = TranscriptAnchorRequest
        fields = [
            'id',
            'content',
            'content_title',
            'requester',
            'requester_username',
            'text_hash',
            'text_length',
            'price_amount',
            'status',
            'anchor',
            'review_note',
            'reviewed_by',
            'reviewed_at',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields

    def get_requester_username(self, obj):
        return obj.requester.username if obj.requester_id else None

    def get_content_title(self, obj):
        return getattr(obj.content, 'original_title', None) or f'Contenido {obj.content_id}'


class TopicPurchaseSerializer(serializers.ModelSerializer):
    topic_id = serializers.IntegerField(source='topic.id', read_only=True)
    topic_title = serializers.CharField(source='topic.title', read_only=True)
    is_paid = serializers.BooleanField(read_only=True)

    class Meta:
        model = TopicPurchase
        fields = [
            'id',
            'topic_id',
            'topic_title',
            'payment_status',
            'price_amount',
            'is_paid',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields

