from rest_framework import serializers
from .models import KnowledgePath, KnowledgePathPurchase, Node
from django.contrib.auth.models import User
from content.models import FileDetails, ContentProfile
from content.utils import build_media_url
from content.image_utils import (
    validate_cover_image_size,
    generate_knowledge_path_image_preview,
    delete_knowledge_path_image_preview,
)
from profiles.models import UserNodeCompletion
from knowledge_paths.services.access_service import (
    funding_visibility_error,
    get_user_purchase,
    user_has_path_access,
    wallet_from_request,
)
from knowledge_paths.services.node_user_activity_service import is_node_available_for_user, is_node_completed_by_user, get_knowledge_path_progress
from knowledge_paths.estimated_duration import (
    EstimatedMinutesError,
    estimated_minutes_error_detail,
    parse_estimated_minutes,
    path_estimated_duration,
)
from knowledge_paths.services.optional_content import serialize_optional_contents
from quizzes.serializers import QuizSerializer


class EstimatedDurationMixin(serializers.Serializer):
    """Path totals. Must be a Serializer so ModelSerializer collects the fields."""

    estimated_minutes = serializers.SerializerMethodField()
    estimated_minutes_complete = serializers.SerializerMethodField()

    def get_estimated_minutes(self, obj):
        minutes, _complete = path_estimated_duration(obj)
        return minutes

    def get_estimated_minutes_complete(self, obj):
        _minutes, complete = path_estimated_duration(obj)
        return complete


def _knowledge_path_image_urls(path, request):
    image = build_media_url(path.image, request) if path.image else None
    preview = (
        build_media_url(path.image_preview, request) if path.image_preview else None
    )
    if preview and getattr(path, 'updated_at', None):
        sep = '&' if '?' in preview else '?'
        preview = f"{preview}{sep}t={int(path.updated_at.timestamp())}"
    return image, preview


class FileDetailsSerializer(serializers.ModelSerializer):
    file = serializers.SerializerMethodField()

    class Meta:
        model = FileDetails
        fields = ['file', 'file_size', 'uploaded_at']

    def get_file(self, obj):
        if obj.file:
            return build_media_url(obj.file, self.context.get('request'))
        return None


class NodeSerializer(serializers.ModelSerializer):
    content_profile_id = serializers.PrimaryKeyRelatedField(source='content_profile', read_only=True)
    is_available = serializers.SerializerMethodField()
    is_completed = serializers.SerializerMethodField()
    club_opens_at = serializers.SerializerMethodField()
    club_schedule_locked = serializers.SerializerMethodField()
    quizzes = QuizSerializer(many=True, read_only=True)
    optional_contents = serializers.SerializerMethodField()
    optional_content_count = serializers.SerializerMethodField()
    estimated_minutes = serializers.IntegerField(
        required=False,
        allow_null=True,
    )
    
    class Meta:
        model = Node
        fields = ['id', 'title', 'description', 'order', 'media_type',
                 'estimated_minutes',
                 'is_available', 'is_completed', 'club_opens_at',
                 'club_schedule_locked', 'content_profile_id', 'quizzes',
                 'optional_contents', 'optional_content_count']
        read_only_fields = ['id', 'order', 'content_profile_id', 'knowledge_path', 'media_type']

    def validate_estimated_minutes(self, value):
        try:
            return parse_estimated_minutes(value)
        except EstimatedMinutesError as exc:
            raise serializers.ValidationError(estimated_minutes_error_detail()) from exc

    def get_is_available(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False
        return is_node_available_for_user(
            obj,
            request.user,
            book_club=self.context.get('book_club'),
            wallet_address=wallet_from_request(request),
            course=self.context.get('course'),
        )

    def get_club_opens_at(self, obj):
        club = self.context.get('book_club')
        if not club:
            return None
        request = self.context.get('request')
        user = request.user if request else None
        from book_clubs.services import is_node_released_for_club

        _, opens_at = is_node_released_for_club(obj, club, user)
        return opens_at

    def get_club_schedule_locked(self, obj):
        club = self.context.get('book_club')
        if not club:
            return False
        request = self.context.get('request')
        user = request.user if request else None
        from book_clubs.services import is_node_released_for_club

        released, _ = is_node_released_for_club(obj, club, user)
        return not released

    def get_is_completed(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False
        is_completed = is_node_completed_by_user(obj, request.user)
        return is_completed

    def get_optional_contents(self, obj):
        if not self.context.get('include_optional_contents'):
            return []
        request = self.context.get('request')
        user = request.user if request else None
        return serialize_optional_contents(obj, user)

    def get_optional_content_count(self, obj):
        annotated = getattr(obj, 'optional_content_count', None)
        if annotated is not None:
            return annotated
        return obj.optional_contents.count()

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        user = request.user if request else None
        if not user_has_path_access(
            user,
            instance.knowledge_path,
            book_club=self.context.get('book_club'),
            wallet_address=wallet_from_request(request),
            course=self.context.get('course'),
        ):
            # Do not leak quiz answers, content IDs, or optional readings.
            data['quizzes'] = []
            data['content_profile_id'] = None
            data['optional_content_count'] = 0
            data.pop('optional_contents', None)
        elif not self.context.get('include_optional_contents'):
            data.pop('optional_contents', None)
        return data


class KnowledgePathSerializer(EstimatedDurationMixin, serializers.ModelSerializer):
    nodes = NodeSerializer(many=True, read_only=True)
    progress = serializers.SerializerMethodField()
    author = serializers.CharField(source='author.username', read_only=True)
    author_id = serializers.IntegerField(source='author.id', read_only=True)
    vote_count = serializers.SerializerMethodField()
    user_vote = serializers.SerializerMethodField()
    image = serializers.SerializerMethodField()
    image_preview = serializers.SerializerMethodField()
    can_be_visible = serializers.SerializerMethodField()
    is_paid_path = serializers.BooleanField(read_only=True)
    is_for_sale = serializers.BooleanField(read_only=True)
    bch_direct_available = serializers.SerializerMethodField()
    user_has_access = serializers.SerializerMethodField()
    user_purchase_status = serializers.SerializerMethodField()
    user_purchase_id = serializers.SerializerMethodField()
    linked_book_clubs = serializers.SerializerMethodField()
    funding_proposal = serializers.SerializerMethodField()

    class Meta:
        model = KnowledgePath
        fields = [
            'id', 'title', 'author', 'author_id', 'description', 'created_at',
            'updated_at', 'nodes', 'progress', 'vote_count', 'user_vote', 'image',
            'image_preview', 'image_focal_x', 'image_focal_y', 'is_visible', 'can_be_visible',
            'certificates_enabled', 'reference_price', 'is_paid_path',
            'sales_enabled', 'is_for_sale', 'bch_direct_available',
            'user_has_access', 'user_purchase_status', 'user_purchase_id',
            'linked_book_clubs', 'funding_proposal',
            'estimated_minutes', 'estimated_minutes_complete',
        ]

    def get_bch_direct_available(self, obj):
        from payments.bch_client import is_bch_direct_configured
        return bool(is_bch_direct_configured() and obj.is_for_sale)

    def get_funding_proposal(self, obj):
        from knowledge_paths.models import PathProposal

        try:
            proposal = obj.funding_proposal
        except PathProposal.DoesNotExist:
            return None
        if proposal.deleted:
            return None
        return {
            'id': proposal.pk,
            'status': proposal.status,
            'goal_sats': proposal.goal_sats,
            'raised_sats': proposal.raised_sats,
        }

    def get_user_has_access(self, obj):
        request = self.context.get('request')
        if not request:
            return not obj.is_paid_path
        return user_has_path_access(
            request.user,
            obj,
            book_club=self.context.get('book_club'),
            wallet_address=wallet_from_request(request),
            course=self.context.get('course'),
        )

    def get_user_purchase_status(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return None
        purchase = get_user_purchase(request.user, obj)
        return purchase.payment_status if purchase else None

    def get_user_purchase_id(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return None
        purchase = get_user_purchase(request.user, obj)
        return purchase.id if purchase else None

    def get_can_be_visible(self, obj):
        return obj.can_be_visible()

    def get_progress(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return None
            
        # Use the service function to get detailed progress
        progress_data = get_knowledge_path_progress(
            request.user,
            obj,
            book_club=self.context.get('book_club'),
            course=self.context.get('course'),
        )
        
        return {
            'completed_nodes': progress_data['completed_nodes'],
            'total_nodes': progress_data['total_nodes'],
            'percentage': progress_data['completion_percentage'],
            'is_completed': progress_data['is_completed']
        }

    def get_vote_count(self, obj):
        return obj.vote_count

    def get_user_vote(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return 0
        return obj.get_user_vote(request.user)
    
    def get_image(self, obj):
        image, _preview = _knowledge_path_image_urls(obj, self.context.get('request'))
        return image

    def get_image_preview(self, obj):
        _image, preview = _knowledge_path_image_urls(obj, self.context.get('request'))
        return preview

    def get_linked_book_clubs(self, obj):
        """Active/closed clubs linked to this path for discovery CTAs on the detail page."""
        from book_clubs.models import BookClubStatus

        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        clubs = obj.book_clubs.exclude(status=BookClubStatus.DRAFT).order_by(
            '-starts_at', '-created_at'
        )
        return [
            {
                'id': club.id,
                'slug': club.slug,
                'title': club.title,
                'status': club.status,
                'is_member': club.user_is_member(user) if user else False,
            }
            for club in clubs
        ]


class KnowledgePathCreateSerializer(serializers.ModelSerializer):
    title = serializers.CharField(required=False, allow_blank=True)
    description = serializers.CharField(required=False, allow_blank=True)
    can_be_visible = serializers.SerializerMethodField()
    image_focal_x = serializers.FloatField(required=False, min_value=0, max_value=1)
    image_focal_y = serializers.FloatField(required=False, min_value=0, max_value=1)
    reference_price = serializers.FloatField(required=False, min_value=0, allow_null=True)
    
    class Meta:
        model = KnowledgePath
        fields = [
            'id', 'title', 'description', 'author', 'created_at', 'image', 'image_preview',
            'image_focal_x', 'image_focal_y', 'is_visible', 'can_be_visible',
            'certificates_enabled', 'reference_price',
        ]
        read_only_fields = ['author', 'created_at', 'image_preview']

    def get_can_be_visible(self, obj):
        return obj.can_be_visible()

    def validate_is_visible(self, value):
        """Validate that knowledge path can be made visible"""
        if value and self.instance is not None:
            funding_error = funding_visibility_error(self.instance)
            if funding_error:
                raise serializers.ValidationError(funding_error)
        if value and not self.instance.can_be_visible():
            raise serializers.ValidationError(
                "Los caminos de conocimiento necesitan al menos un nodo para ser visibles"
            )
        return value

    def validate_image(self, value):
        if value:
            try:
                validate_cover_image_size(value)
            except ValueError as e:
                raise serializers.ValidationError(str(e)) from e
        return value

    def create(self, validated_data):
        """Override create to ensure visibility and certificates start disabled"""
        validated_data['is_visible'] = False  # New knowledge paths start as not visible
        validated_data['certificates_enabled'] = False
        instance = super().create(validated_data)
        instance.refresh_from_db()
        if instance.image:
            generate_knowledge_path_image_preview(instance)
        return instance

    def update(self, instance, validated_data):
        image_updated = 'image' in validated_data
        if image_updated:
            delete_knowledge_path_image_preview(instance, save=False)
            if instance.image:
                instance.image.delete(save=False)
            instance.image = validated_data['image']
        
        # Update focal point
        if 'image_focal_x' in validated_data:
            instance.image_focal_x = validated_data['image_focal_x']
        if 'image_focal_y' in validated_data:
            instance.image_focal_y = validated_data['image_focal_y']
        
        # Update other fields
        instance.title = validated_data.get('title', instance.title)
        instance.description = validated_data.get('description', instance.description)
        
        # Handle visibility with validation
        if 'is_visible' in validated_data:
            new_visibility = validated_data['is_visible']
            if new_visibility:
                funding_error = funding_visibility_error(instance)
                if funding_error:
                    raise serializers.ValidationError({'is_visible': funding_error})
            if new_visibility and not instance.can_be_visible():
                raise serializers.ValidationError({
                    'is_visible': "Los caminos de conocimiento necesitan al menos un nodo para ser visibles"
                })
            instance.is_visible = new_visibility

        if 'certificates_enabled' in validated_data:
            instance.certificates_enabled = validated_data['certificates_enabled']

        if 'reference_price' in validated_data:
            price = validated_data['reference_price']
            instance.reference_price = 0 if price is None else price
        
        instance.save()

        if image_updated and instance.image:
            generate_knowledge_path_image_preview(instance)

        return instance

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        image, preview = _knowledge_path_image_urls(instance, request)
        data['image'] = image
        data['image_preview'] = preview
        return data


class KnowledgePathPurchaseSerializer(serializers.ModelSerializer):
    knowledge_path_id = serializers.IntegerField(source='knowledge_path.id', read_only=True)
    knowledge_path_title = serializers.CharField(source='knowledge_path.title', read_only=True)
    is_paid = serializers.BooleanField(read_only=True)

    class Meta:
        model = KnowledgePathPurchase
        fields = [
            'id',
            'knowledge_path_id',
            'knowledge_path_title',
            'payment_status',
            'price_amount',
            'is_paid',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields


class KnowledgePathBasicSerializer(serializers.ModelSerializer):
    image = serializers.SerializerMethodField()
    image_preview = serializers.SerializerMethodField()

    class Meta:
        model = KnowledgePath
        fields = [
            'id', 'title', 'image', 'image_preview', 'image_focal_x', 'image_focal_y',
            'reference_price',
        ]

    def get_image(self, obj):
        image, _preview = _knowledge_path_image_urls(obj, self.context.get('request'))
        return image

    def get_image_preview(self, obj):
        _image, preview = _knowledge_path_image_urls(obj, self.context.get('request'))
        return preview


class KnowledgePathEngagedSerializer(EstimatedDurationMixin, serializers.ModelSerializer):
    author = serializers.CharField(source='author.username', read_only=True)
    author_id = serializers.IntegerField(source='author.id', read_only=True)
    image = serializers.SerializerMethodField()
    image_preview = serializers.SerializerMethodField()

    class Meta:
        model = KnowledgePath
        fields = [
            'id', 'title', 'description', 'author', 'author_id', 'created_at',
            'image', 'image_preview', 'image_focal_x', 'image_focal_y',
            'estimated_minutes', 'estimated_minutes_complete',
        ]

    def get_image(self, obj):
        image, _preview = _knowledge_path_image_urls(obj, self.context.get('request'))
        return image

    def get_image_preview(self, obj):
        _image, preview = _knowledge_path_image_urls(obj, self.context.get('request'))
        return preview


class KnowledgePathListSerializer(EstimatedDurationMixin, serializers.ModelSerializer):
    author = serializers.CharField(source='author.username', read_only=True)
    author_id = serializers.IntegerField(source='author.id', read_only=True)
    vote_count = serializers.SerializerMethodField()
    user_vote = serializers.SerializerMethodField()
    image = serializers.SerializerMethodField()
    image_preview = serializers.SerializerMethodField()
    can_be_visible = serializers.SerializerMethodField()
    is_paid_path = serializers.BooleanField(read_only=True)

    class Meta:
        model = KnowledgePath
        fields = [
            'id', 'title', 'description', 'author', 'author_id', 'created_at',
            'vote_count', 'user_vote', 'image', 'image_preview',
            'image_focal_x', 'image_focal_y', 'is_visible', 'can_be_visible',
            'reference_price', 'is_paid_path',
            'estimated_minutes', 'estimated_minutes_complete',
        ]

    def get_can_be_visible(self, obj):
        return obj.can_be_visible()

    def get_vote_count(self, obj):
        return getattr(obj, '_vote_count', 0)

    def get_user_vote(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return 0
        return getattr(obj, '_user_vote', 0)
    
    def get_image(self, obj):
        image, _preview = _knowledge_path_image_urls(obj, self.context.get('request'))
        return image

    def get_image_preview(self, obj):
        _image, preview = _knowledge_path_image_urls(obj, self.context.get('request'))
        return preview


# Add a new serializer for reordering
class NodeReorderSerializer(serializers.Serializer):
    node_orders = serializers.ListField(
        child=serializers.DictField(
            child=serializers.IntegerField()
        )
    )

    def validate_node_orders(self, value):
        """
        Validate that each dict in the list has 'id' and 'order' keys
        """
        for item in value:
            if not all(k in item for k in ('id', 'order')):
                raise serializers.ValidationError(
                    "Cada elemento debe tener los campos 'id' y 'order'"
                )
        return value
