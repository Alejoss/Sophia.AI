import os
import uuid
from django.db import models
from django.contrib.auth.models import User
from django.apps import apps
from django.contrib.contenttypes.models import ContentType

from content.s3_key_utils import sanitize_filename_for_s3_key
from content.transcript_utils import sync_transcript_derived_fields
from utils.db_encoding import TextJSONField


class Library(models.Model):
    #  Represents a collection of content items grouped by a specific user.
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    name = models.CharField(max_length=100, blank=True)

    def __str__(self):
        return f"{self.name} (Owner: {self.user.username})"


def collection_banner_upload_path(instance, filename):
    """S3 path for a collection's wide banner.

    Example: collection_banners/<library_id>/<uuid>_<filename>
    """
    safe_name = sanitize_filename_for_s3_key(filename)
    library_id = instance.library_id or 0
    return f"collection_banners/{library_id}/{uuid.uuid4().hex}_{safe_name}"


class Collection(models.Model):
    # Organizes content within a library into distinct categories or themes.
    library = models.ForeignKey(Library, on_delete=models.CASCADE)
    name = models.CharField(max_length=100)
    description = models.CharField(
        max_length=300,
        blank=True,
        default='',
        help_text="Short description of the collection (max 300 characters).",
    )
    is_public = models.BooleanField(
        default=False,
        help_text="When true, authenticated users can discover this collection and view visible items.",
    )
    banner = models.ImageField(
        upload_to=collection_banner_upload_path,
        null=True,
        blank=True,
        max_length=255,
        help_text="Wide image shown on the shared collections page and on the collection.",
    )

    def __str__(self):
        return f"{self.name} in {self.library.name}"


class Content(models.Model):
    """
    Core content model representing the immutable aspects of the content.
    This is the 'source of truth' for the actual content.
    """
    MEDIA_TYPES = [
        ('VIDEO', 'Video'),
        ('AUDIO', 'Audio'),
        ('TEXT', 'Text'),
        ('IMAGE', 'Image')
    ]
    
    # Original upload information
    uploaded_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    media_type = models.CharField(max_length=5, choices=MEDIA_TYPES, default='TEXT')
    original_title = models.CharField(max_length=255, blank=True, null=True)  # The original title when first uploaded
    original_author = models.CharField(max_length=255, blank=True, null=True)  # Original creator/author
    url = models.URLField(max_length=2000, blank=True, null=True)  # For URL-based content
    has_spanish_subtitles = models.BooleanField(default=False)
    has_spanish_dubbing = models.BooleanField(default=False)
    
    # Content classification
    topics = models.ManyToManyField('Topic', related_name='contents', blank=True)
    
    created_at = models.DateTimeField(auto_now_add=True)
    # When the work itself was made, as entered by a user. Not the row insert time.
    authored_on = models.DateField(
        null=True,
        blank=True,
        help_text=(
            'Calendar date when the work itself was created. Optional, and entered by a user. '
            'Distinct from created_at, which is when this record was saved.'
        ),
    )
    # Playback length for video and audio. Null until a worker records it.
    duration_ms = models.PositiveIntegerField(
        null=True,
        blank=True,
        help_text=(
            'Playback length in milliseconds. Shared by every profile of this content. '
            'Null until recorded.'
        ),
    )

    def __str__(self):
        return f"Content: {self.original_title}"

    @property
    def is_url_content(self):
        """Returns whether this content is URL-based"""
        return bool(self.url)

    def get_vote_count(self, topic=None):
        """Get the current vote count, optionally filtered by topic"""
        
        VoteCount = apps.get_model('votes', 'VoteCount')
        content_type = ContentType.objects.get_for_model(self)
        
        vote_count = VoteCount.objects.filter(
            content_type=content_type,
            object_id=self.id,
            topic=topic
        ).first()
                    
        result = vote_count.vote_count if vote_count else 0
        return result

    @property
    def vote_count(self):
        """Get the global vote count (for backward compatibility)"""
        return self.get_vote_count()

    def get_user_vote(self, user, topic=None):
        """Get the user's vote status, optionally filtered by topic"""
        Vote = apps.get_model('votes', 'Vote')
        content_type = ContentType.objects.get_for_model(self)
        vote = Vote.objects.filter(
            user=user,
            content_type=content_type,
            object_id=self.id,
            topic=topic
        ).first()
        return vote.value if vote else 0

    def can_be_modified_by(self, user):
        """
        Check if the content can be modified by the given user.
        Content can only be modified if:
        1. The user is the original uploader
        2. No other users have added this content to their libraries
        """
        if not user or not self.uploaded_by:
            return False
        
        # Check if the user is the original uploader
        if user.id != self.uploaded_by.id:
            return False
        
        # Check if there are any content profiles from other users
        other_user_profiles = self.profiles.exclude(user=user)
        return not other_user_profiles.exists()

    def get_other_user_profiles_count(self):
        """Get the count of content profiles from users other than the original uploader"""
        if not self.uploaded_by:
            return 0
        return self.profiles.exclude(user=self.uploaded_by).count()


def content_profile_thumbnail_upload_path(instance, filename):
    """S3 path for user-owned thumbnails.

    Example: content_profile_thumbnails/<content_id>/<user_id>/<uuid>_<filename>
    """
    safe_name = sanitize_filename_for_s3_key(filename)
    content_id = instance.content_id or 0
    user_id = instance.user_id or 0
    return f"content_profile_thumbnails/{content_id}/{user_id}/{uuid.uuid4().hex}_{safe_name}"


def content_profile_thumbnail_preview_path(instance, filename):
    """Downsized WebP for lists/cards (ContentDisplay, topic content grids)."""
    content_id = instance.content_id or 0
    user_id = instance.user_id or 0
    return f"content_profile_thumbnails/{content_id}/{user_id}/preview.webp"


class ContentProfile(models.Model):
    """
    Represents a user's personalized view/version of a content.
    Multiple users can have different profiles for the same content.
    """
    content = models.ForeignKey(Content, on_delete=models.CASCADE, related_name='profiles')
    user = models.ForeignKey(User, on_delete=models.CASCADE, null=True, blank=True)
    collection = models.ForeignKey('Collection', on_delete=models.SET_NULL, null=True, blank=True)
    
    # User's personalized metadata
    title = models.CharField(max_length=255, blank=True, null=True)  # User's custom title
    author = models.CharField(max_length=255, blank=True, null=True)  # User's attribution
    personal_note = models.TextField(blank=True, null=True)
    is_visible = models.BooleanField(default=True)  # Controls whether this content appears in search results
    is_producer = models.BooleanField(default=False)  # Indicates whether this user is the producer of the content
    # Staff-curated shelf for the Search landing page (requires thumbnail + visibility).
    is_featured = models.BooleanField(
        default=False,
        db_index=True,
        help_text='When true, eligible to appear in the Search page featured books section.',
    )
    featured_order = models.PositiveIntegerField(
        default=0,
        help_text='Lower values appear first among featured books.',
    )

    # Editable thumbnail for this user's view of the content.
    # If not set, the app falls back to the content's og_image/favicons.
    thumbnail = models.ImageField(
        upload_to=content_profile_thumbnail_upload_path,
        null=True,
        blank=True,
        max_length=255
    )
    thumbnail_preview = models.ImageField(
        upload_to=content_profile_thumbnail_preview_path,
        null=True,
        blank=True,
        max_length=255,
        help_text="Auto-generated downsized thumbnail for list/card views.",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ['content', 'user']  # Each user can have only one profile per content

    def __str__(self):
        return f"{self.user.username}'s view of {self.title or self.content.original_title}"

    @property
    def display_title(self):
        """Returns the custom title if set, otherwise falls back to original"""
        return self.title or self.content.original_title

    @property
    def display_author(self):
        """Returns the custom author if set, otherwise falls back to original"""
        return self.author or self.content.original_author


def content_file_upload_path(instance, filename):
    """S3 path: content/{media_type}/{user_id}/{uuid}_{filename}. Same structure as presign flow."""
    safe_name = sanitize_filename_for_s3_key(filename)
    media_type = getattr(instance.content, 'media_type', 'TEXT')
    media_slug = 'document' if media_type == 'TEXT' else media_type.lower()
    user_id = instance.content.uploaded_by_id or 0
    return f"content/{media_slug}/{user_id}/{uuid.uuid4().hex}_{safe_name}"


def file_suggestion_upload_path(instance, filename):
    """S3/local path for file suggestions tied to a content."""
    safe_name = sanitize_filename_for_s3_key(filename)
    content_id = instance.content_id or 0
    user_id = instance.suggested_by_id or 0
    return f"content_suggestions/files/{content_id}/{user_id}/{uuid.uuid4().hex}_{safe_name}"


class FileDetails(models.Model):
    """Handles file storage and content analysis"""
    content = models.OneToOneField(Content, on_delete=models.CASCADE, related_name='file_details')
    file = models.FileField(
        upload_to=content_file_upload_path,
        blank=True,
        null=True,
        max_length=512,
    )  # Optional for URL content; S3 keys exceed Django's default 100 chars
    file_size = models.PositiveBigIntegerField(blank=True, null=True)  # BigInteger for files > 2GB

    # Open Graph metadata (automatically extracted for URLs)
    og_description = models.TextField(blank=True, null=True)
    og_image = models.URLField(max_length=2000, blank=True, null=True)
    og_type = models.CharField(max_length=50, blank=True, null=True)
    og_site_name = models.CharField(max_length=255, blank=True, null=True)
    
    uploaded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Details for {self.content.original_title}"

    @property
    def url(self):
        """Returns the content URL - either file URL or content URL"""
        if self.content.is_url_content:
            return self.content.url
        if self.file:
            return self.file.url
        return None

    @property 
    def display_description(self):
        """Returns the Open Graph description if available"""
        return self.og_description


class ContentTranscript(models.Model):
    """
    Canonical plain-text artifact for a Content item (VIDEO, AUDIO, or TEXT/PDF).

    Stores the artifacts produced by the external worker pipeline:
    parsed_plain → processed_plain → obsidian_markdown.
    Optional source_subtitles (SRT/VTT) enables timed segments for A/V players.

    Content is atomic: the same row is used for Whisper/captions (A/V) and for
    PDF/text extracts (TEXT). Knowledge-path snapshots and Bitcoin text hashes
    both read this normalized plain text. Embedding bookkeeping lives on
    ContentEmbedding; ``text_hash`` here is the usual source_hash for staleness.
    """
    FORMAT_CHOICES = [
        ('SRT', 'SubRip (.srt)'),
        ('VTT', 'WebVTT (.vtt)'),
        ('PLAIN', 'Plain text extract (PDF/TEXT)'),
    ]

    content = models.OneToOneField(
        Content,
        on_delete=models.CASCADE,
        related_name='transcript',
    )
    parsed_plain = models.TextField(
        blank=True,
        help_text='Post-SRT plain text before spaCy (worker: parsed_plain).',
    )
    processed_plain = models.TextField(
        blank=True,
        help_text=(
            'spaCy-cleaned or PDF-extracted plain text; primary source for '
            'hash, snapshots, and RAG.'
        ),
    )
    obsidian_markdown = models.TextField(
        blank=True,
        help_text='Obsidian note: YAML frontmatter + processed body.',
    )
    obsidian_frontmatter = models.JSONField(
        default=dict,
        blank=True,
        help_text='Parsed YAML frontmatter from obsidian_markdown.',
    )
    source_subtitles = models.TextField(
        blank=True,
        help_text='Optional raw SRT/VTT in memory for timed segments (A/V; not required for TEXT).',
    )
    format = models.CharField(
        max_length=5,
        choices=FORMAT_CHOICES,
        default='SRT',
    )
    segments = models.JSONField(
        default=list,
        blank=True,
        help_text='Parsed cues from source_subtitles: index, start_ms, end_ms, text.',
    )
    text_length = models.PositiveIntegerField(blank=True, null=True)
    text_hash = models.CharField(
        max_length=64,
        blank=True,
        null=True,
        help_text='SHA-256 of normalized processed_plain (fallback: parsed_plain / Obsidian body).',
    )
    text_hash_locked = models.BooleanField(
        default=False,
        help_text=(
            'When True, text_hash was set by an external worker (Vincent) and must '
            'not be recomputed on save. Cleared when transcript artifacts are replaced.'
        ),
    )
    hash_plain_text = models.TextField(
        blank=True,
        help_text=(
            'Exact normalized UTF-8 plain text whose SHA-256 is text_hash, when set '
            'via external hash ingest. Preferred for public display/verification so '
            'users can reconstruct the digest even if SQL_ASCII degraded other fields.'
        ),
    )
    language = models.CharField(
        max_length=10,
        blank=True,
        help_text='ISO 639-1 language code, e.g. es or en.',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            models.Index(fields=['text_hash'], name='content_transcript_hash_idx'),
            models.Index(fields=['language'], name='content_transcript_lang_idx'),
        ]

    def __str__(self):
        title = self.content.original_title or self.content_id
        return f"Transcript for {title}"

    def save(self, *args, **kwargs):
        # Legacy SQL_ASCII clusters reject UTF-8 (accents in Spanish transcripts /
        # SRT). prepare_* is a no-op on UTF8; on SQL_ASCII it degrades before
        # sync so text_hash matches what is actually persisted — unless the hash
        # was locked by external ingest (Vincent), in which case hash_plain_text
        # keeps the original normalized UTF-8 for verification/display.
        from utils.db_encoding import prepare_json_for_db, prepare_text_for_db

        self.parsed_plain = prepare_text_for_db(self.parsed_plain)
        self.processed_plain = prepare_text_for_db(self.processed_plain)
        self.obsidian_markdown = prepare_text_for_db(self.obsidian_markdown)
        self.source_subtitles = prepare_text_for_db(self.source_subtitles)
        self.language = prepare_text_for_db(self.language)
        self.obsidian_frontmatter = prepare_json_for_db(self.obsidian_frontmatter or {})
        self.segments = prepare_json_for_db(self.segments or [])
        # Do not run prepare_text_for_db on hash_plain_text — it must stay the
        # exact normalized UTF-8 bytes that produce text_hash.

        sync_transcript_derived_fields(self)

        self.obsidian_frontmatter = prepare_json_for_db(self.obsidian_frontmatter or {})
        self.segments = prepare_json_for_db(self.segments or [])
        super().save(*args, **kwargs)
        from content.transcript_generation import settle_generation_requests_for_content

        settle_generation_requests_for_content(self.content)


class ContentEmbedding(models.Model):
    """
    Vector-index bookkeeping for any Content (VIDEO, AUDIO, TEXT, …).

    Vectors live in Qdrant; this row only tracks whether the current source
    hash is indexed. VIDEO, AUDIO, and TEXT all use ``ContentTranscript.text_hash``
    as the usual ``source_hash`` for staleness (PDF/text extract for TEXT).
    """

    STATUS_PENDING = 'pending'
    STATUS_INDEXED = 'indexed'
    STATUS_STALE = 'stale'
    STATUS_FAILED = 'failed'
    STATUS_SKIPPED = 'skipped'
    STATUS_CHOICES = [
        (STATUS_PENDING, 'Pending'),
        (STATUS_INDEXED, 'Indexed'),
        (STATUS_STALE, 'Stale'),
        (STATUS_FAILED, 'Failed'),
        (STATUS_SKIPPED, 'Skipped'),
    ]

    # Back-compat aliases used across ingest/chat code and tests.
    EMBEDDING_STATUS_PENDING = STATUS_PENDING
    EMBEDDING_STATUS_INDEXED = STATUS_INDEXED
    EMBEDDING_STATUS_STALE = STATUS_STALE
    EMBEDDING_STATUS_FAILED = STATUS_FAILED
    EMBEDDING_STATUS_SKIPPED = STATUS_SKIPPED
    EMBEDDING_STATUS_CHOICES = STATUS_CHOICES

    content = models.OneToOneField(
        Content,
        on_delete=models.CASCADE,
        related_name='embedding',
    )
    status = models.CharField(
        max_length=16,
        choices=STATUS_CHOICES,
        default=STATUS_PENDING,
        db_index=True,
        help_text='Whether current source_hash is indexed in the external vector DB.',
    )
    model = models.CharField(
        max_length=64,
        blank=True,
        help_text='Embedding model last used when status=indexed (set by embed worker ack).',
    )
    dims = models.PositiveSmallIntegerField(
        blank=True,
        null=True,
        help_text='Vector dimensions for model.',
    )
    chunk_count = models.PositiveIntegerField(
        blank=True,
        null=True,
        help_text='Number of chunks upserted to the vector DB on last successful index.',
    )
    source_hash = models.CharField(
        max_length=64,
        blank=True,
        null=True,
        help_text=(
            'Hash of the source that was indexed '
            '(ContentTranscript.text_hash for VIDEO/AUDIO/TEXT).'
        ),
    )
    embedded_at = models.DateTimeField(
        blank=True,
        null=True,
        help_text='When the vector DB was last successfully updated for this content.',
    )
    error = models.TextField(
        blank=True,
        help_text='Last embed-worker error message when status=failed.',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            models.Index(fields=['source_hash'], name='content_emb_source_hash_idx'),
            models.Index(fields=['status'], name='content_emb_status_idx'),
        ]

    def __str__(self):
        title = self.content.original_title or self.content_id
        return f"Embedding({self.status}) for {title}"

    def save(self, *args, **kwargs):
        from utils.db_encoding import prepare_text_for_db

        self.model = prepare_text_for_db(self.model)
        self.error = prepare_text_for_db(self.error)
        self.source_hash = prepare_text_for_db(self.source_hash) if self.source_hash else self.source_hash
        super().save(*args, **kwargs)


class BlockchainInteraction(models.Model):
    # Legacy stub — unused. Prefer TranscriptAnchor for transcript certification.

    content = models.OneToOneField(Content, on_delete=models.CASCADE)
    transaction_receipt = models.JSONField(blank=True, null=True)

    def __str__(self):
        return f"Blockchain Interaction for {self.content.title}"


class TranscriptAnchor(models.Model):
    """
    Certification of a content transcript's text_hash on Bitcoin.

    The digest is written directly in an OP_RETURN output (proof of existence).
    Rows snapshot text_hash at certify time so re-ingested transcripts can be
    re-anchored without rewriting history. Optional ipfs_cid is only a pointer
    to the text off-chain — not part of the Bitcoin proof.

    Planned Ethereum registry integration must reuse the matching archived text
    and digest, never resolve an old certificate through the latest transcript.
    A copied btc_txid is a reference, not Ethereum verification of Bitcoin.
    See docs/hackathon/hackathon-ethereum-credentials.md.
    """

    STATUS_PENDING = 'pending'
    STATUS_BTC_BROADCAST = 'btc_broadcast'
    STATUS_ANCHORED = 'anchored'
    STATUS_FAILED = 'failed'
    STATUS_CHOICES = [
        (STATUS_PENDING, 'Pending'),
        (STATUS_BTC_BROADCAST, 'Bitcoin broadcast'),
        (STATUS_ANCHORED, 'Anchored on Bitcoin'),
        (STATUS_FAILED, 'Failed'),
    ]

    BTC_NETWORK_MAINNET = 'mainnet'
    BTC_NETWORK_TESTNET = 'testnet'
    BTC_NETWORK_SIGNET = 'signet'
    BTC_NETWORK_REGTEST = 'regtest'
    BTC_NETWORK_CHOICES = [
        (BTC_NETWORK_MAINNET, 'Bitcoin mainnet'),
        (BTC_NETWORK_TESTNET, 'Bitcoin testnet'),
        (BTC_NETWORK_SIGNET, 'Bitcoin signet'),
        (BTC_NETWORK_REGTEST, 'Bitcoin regtest'),
    ]

    # Magic prefix written before the 32-byte digest in OP_RETURN (ASCII).
    DEFAULT_OP_RETURN_PREFIX = 'ACBC1'

    content = models.ForeignKey(
        Content,
        on_delete=models.CASCADE,
        related_name='transcript_anchors',
    )
    text_hash = models.CharField(
        max_length=64,
        help_text='SHA-256 hex digest snapshot (same algorithm as ContentTranscript.text_hash).',
    )
    text_length = models.PositiveIntegerField(
        blank=True,
        null=True,
        help_text='Length of normalized hash-source text at certify time.',
    )
    certified_plain_text = models.TextField(
        blank=True,
        help_text=(
            'Exact normalized plain text whose SHA-256 is text_hash '
            '(snapshot at certify time for public verification).'
        ),
    )
    op_return_prefix = models.CharField(
        max_length=16,
        default=DEFAULT_OP_RETURN_PREFIX,
        help_text='ASCII prefix prepended to text_hash bytes in the Bitcoin OP_RETURN.',
    )

    btc_network = models.CharField(
        max_length=16,
        choices=BTC_NETWORK_CHOICES,
        default=BTC_NETWORK_SIGNET,
    )
    btc_txid = models.CharField(
        max_length=64,
        blank=True,
        help_text='Bitcoin transaction id (64 hex chars) once broadcast.',
    )
    btc_op_return_hex = models.CharField(
        max_length=256,
        blank=True,
        help_text='Hex payload pushed in OP_RETURN (prefix ASCII bytes + 32-byte digest).',
    )
    btc_block_height = models.PositiveIntegerField(blank=True, null=True)
    btc_block_hash = models.CharField(max_length=64, blank=True)
    btc_confirmations = models.PositiveIntegerField(default=0)
    btc_confirmed_at = models.DateTimeField(blank=True, null=True)

    ipfs_cid = models.CharField(
        max_length=128,
        blank=True,
        help_text='Optional IPFS CID for the certified plain text (off-chain pointer only).',
    )

    status = models.CharField(
        max_length=32,
        choices=STATUS_CHOICES,
        default=STATUS_PENDING,
        db_index=True,
    )
    error_message = models.TextField(blank=True)
    anchored_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='transcript_anchors',
    )
    metadata = models.JSONField(
        default=dict,
        blank=True,
        help_text='Flexible extras (explorer URLs, raw receipts, etc.).',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['text_hash'], name='transcript_anchor_hash_idx'),
            models.Index(fields=['btc_txid'], name='transcript_anchor_btc_idx'),
            models.Index(fields=['status', 'created_at'], name='transcript_anchor_status_idx'),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=['content', 'text_hash'],
                name='unique_transcript_anchor_content_hash',
            ),
        ]

    def __str__(self):
        short = (self.text_hash or '')[:12]
        return f"Anchor {self.content_id} {short}… [{self.status}]"

    @property
    def matches_current_transcript(self):
        """True if this row's hash equals the content's current transcript hash."""
        transcript = getattr(self.content, 'transcript', None)
        if transcript is None or not self.text_hash:
            return False
        return (transcript.text_hash or '') == self.text_hash

    @property
    def is_btc_confirmed(self):
        return self.status == self.STATUS_ANCHORED and bool(self.btc_txid)

    def build_op_return_payload_hex(self):
        """
        prefix (ASCII) + raw 32-byte digest → hex string for OP_RETURN data.
        """
        if not self.text_hash or len(self.text_hash) != 64:
            raise ValueError('text_hash must be a 64-char SHA-256 hex digest')
        prefix = (self.op_return_prefix or self.DEFAULT_OP_RETURN_PREFIX).encode('ascii')
        digest = bytes.fromhex(self.text_hash)
        return (prefix + digest).hex()


class TranscriptAnchorRequest(models.Model):
    """
    Paid request to anchor a transcript hash on Bitcoin.

    Any authenticated user may start; after NOWPayments, BCH-direct, or token
    payment succeeds, the platform wallet broadcasts the OP_RETURN automatically.
    ``paid_pending_review`` means paid and broadcast is in progress or deferred
    (fees/funds); staff can retry emit or reject (no automatic refund).
    """

    STATUS_PENDING_PAYMENT = 'pending_payment'
    STATUS_PAID_PENDING_REVIEW = 'paid_pending_review'
    STATUS_APPROVED = 'approved'
    STATUS_REJECTED = 'rejected'
    STATUS_CHOICES = [
        (STATUS_PENDING_PAYMENT, 'Pending payment'),
        (STATUS_PAID_PENDING_REVIEW, 'Paid — broadcasting / retry'),
        (STATUS_APPROVED, 'Approved (broadcast)'),
        (STATUS_REJECTED, 'Rejected'),
    ]

    ACTIVE_STATUSES = (STATUS_PENDING_PAYMENT, STATUS_PAID_PENDING_REVIEW)

    requester = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='transcript_anchor_requests',
    )
    content = models.ForeignKey(
        Content,
        on_delete=models.CASCADE,
        related_name='transcript_anchor_requests',
    )
    text_hash = models.CharField(
        max_length=64,
        help_text='SHA-256 hex digest snapshot at request time.',
    )
    text_length = models.PositiveIntegerField(blank=True, null=True)
    price_amount = models.FloatField(default=1.0)
    status = models.CharField(
        max_length=32,
        choices=STATUS_CHOICES,
        default=STATUS_PENDING_PAYMENT,
        db_index=True,
    )
    anchor = models.ForeignKey(
        TranscriptAnchor,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='requests',
    )
    review_note = models.TextField(blank=True)
    reviewed_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='reviewed_transcript_anchor_requests',
    )
    reviewed_at = models.DateTimeField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status', 'created_at'], name='anchor_req_status_idx'),
            models.Index(fields=['text_hash'], name='anchor_req_hash_idx'),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=['text_hash'],
                condition=models.Q(
                    status__in=['pending_payment', 'paid_pending_review'],
                ),
                name='unique_active_anchor_request_per_hash',
            ),
        ]

    def __str__(self):
        short = (self.text_hash or '')[:12]
        return f'AnchorRequest {self.pk} content={self.content_id} {short}… [{self.status}]'

    @property
    def is_paid_pending_review(self):
        return self.status == self.STATUS_PAID_PENDING_REVIEW


class TranscriptGenerationRequest(models.Model):
    """
    Paid request to generate a missing transcript for one content item.

    After payment, the row is queued for the external transcript worker.
    When the worker stores a ContentTranscript, the text is public and
    ContentEmbedding is marked pending so Consultas can index it.
    """

    STATUS_PENDING_PAYMENT = 'pending_payment'
    STATUS_QUEUED = 'queued'
    STATUS_COMPLETED = 'completed'
    STATUS_CANCELLED = 'cancelled'
    STATUS_CHOICES = [
        (STATUS_PENDING_PAYMENT, 'Pending payment'),
        (STATUS_QUEUED, 'Paid — queued for transcription'),
        (STATUS_COMPLETED, 'Completed'),
        (STATUS_CANCELLED, 'Cancelled'),
    ]
    OPEN_STATUSES = (STATUS_PENDING_PAYMENT, STATUS_QUEUED)

    requester = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='transcript_generation_requests',
    )
    content = models.ForeignKey(
        Content,
        on_delete=models.CASCADE,
        related_name='transcript_generation_requests',
    )
    price_amount = models.FloatField(default=1.0)
    status = models.CharField(
        max_length=32,
        choices=STATUS_CHOICES,
        default=STATUS_PENDING_PAYMENT,
        db_index=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status', 'created_at'], name='transcript_gen_status_idx'),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=['content'],
                condition=models.Q(status__in=['pending_payment', 'queued']),
                name='unique_open_transcript_generation',
            ),
        ]

    def __str__(self):
        return f'TranscriptGeneration {self.pk} content={self.content_id} [{self.status}]'


def topic_image_path(instance, filename):
    # Get the file extension
    ext = filename.split('.')[-1]
    # Create a new filename using the topic id and extension
    return f'topic_images/{instance.id}/topic_image.{ext}'


def topic_image_thumbnail_path(instance, filename):
    # Downsized cover used in topic listings. Always WebP, keyed by topic id.
    return f'topic_images/{instance.id}/topic_image_thumb.webp'

class Topic(models.Model):
    # Represents a subject under which multiple contents and discussions can be grouped.

    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    creator = models.ForeignKey(User, on_delete=models.CASCADE, null=True, blank=True)
    topic_image = models.ImageField(
        upload_to=topic_image_path,
        null=True,
        blank=True,
        max_length=255
    )
    topic_image_thumbnail = models.ImageField(
        upload_to=topic_image_thumbnail_path,
        null=True,
        blank=True,
        max_length=255,
        help_text="Auto-generated downsized cover used in topic listings."
    )
    topic_image_focal_x = models.FloatField(default=0.5, blank=True)
    topic_image_focal_y = models.FloatField(default=0.5, blank=True)
    is_public = models.BooleanField(
        default=True,
        help_text='When false, the topic is hidden from public listings and search.',
    )
    chat_enabled = models.BooleanField(
        default=False,
        help_text='When true, the Consultas (RAG consultations) tab is visible on the topic page.',
    )
    reference_price = models.FloatField(
        default=0,
        blank=True,
        null=True,
        help_text='USD price for Consultas. 0 or null means consultations are free.',
    )
    sales_enabled = models.BooleanField(
        default=True,
        help_text='Staff: allow buyers to purchase Consultas when the topic has a price.',
    )
    activity_score = models.IntegerField(
        default=0,
        db_default=0,
        db_index=True,
        help_text='Cached ranking score from contents, likes, comments, and timeline presence.',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    moderators = models.ManyToManyField(
        User,
        related_name='moderated_topics',
        blank=True,
    )
    related_topics = models.ManyToManyField('self', blank=True, related_name='related_to', symmetrical=False)

    def __str__(self):
        return self.title

    def is_moderator_or_creator(self, user):
        return user == self.creator or user in self.moderators.all()

    def can_be_viewed_by(self, user):
        if self.is_public:
            return True
        if user and user.is_authenticated:
            if user.is_staff or self.is_moderator_or_creator(user):
                return True
        return False

    def indexed_transcript_count(self):
        """Contents in this topic with ContentEmbedding.status=indexed (any media type)."""
        annotated = getattr(self, '_indexed_transcript_count', None)
        if annotated is not None:
            return annotated
        from content.models import ContentEmbedding
        count = self.contents.filter(
            embedding__status=ContentEmbedding.STATUS_INDEXED,
        ).count()
        # Serializer reads this twice (count and chat_can_enable). Keep the
        # result on the instance so a single topic does not COUNT twice.
        self._indexed_transcript_count = count
        return count

    def has_indexed_transcripts(self):
        return self.indexed_transcript_count() > 0

    @property
    def is_paid_topic(self):
        return bool(self.reference_price and self.reference_price > 0)

    @property
    def is_for_sale(self):
        """Paid Consultas that staff currently allows buyers to purchase."""
        return self.is_paid_topic and self.sales_enabled


class TopicPurchase(models.Model):
    """Entitlement for a user who pays for topic Consultas."""

    PAYMENT_STATUS_CHOICES = (
        ('PENDING', 'Pending'),
        ('PAID', 'Paid'),
        ('REFUNDED', 'Refunded'),
    )

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='topic_purchases')
    topic = models.ForeignKey(Topic, on_delete=models.CASCADE, related_name='purchases')
    payment_status = models.CharField(
        max_length=20,
        choices=PAYMENT_STATUS_CHOICES,
        default='PENDING',
    )
    price_amount = models.FloatField(help_text='USD price snapshot at purchase time')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = [['user', 'topic']]
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.user_id} → topic {self.topic_id} ({self.payment_status})'

    @property
    def is_paid(self):
        return self.payment_status == 'PAID'


class TopicChatQuery(models.Model):
    """
    One independent RAG consultation on a topic (question + answer + sources).

    Not a multi-turn thread: each row is a separate query. Conversation memory /
    embedding of chat history is out of scope for this model.
    """

    # Free-tier cap across all topics. Premium/token unlimited is wired later via
    # content.topic_chat_quota.user_daily_consultation_limit.
    MAX_PER_USER_PER_DAY = 3

    topic = models.ForeignKey(
        Topic,
        on_delete=models.CASCADE,
        related_name='chat_queries',
    )
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='topic_chat_queries',
    )
    question = models.TextField()
    answer = models.TextField()
    sources = TextJSONField(
        default=list,
        blank=True,
        help_text='Citation payloads returned with the answer (index, content_id, excerpt, …).',
    )
    retrieved_chunk_count = models.PositiveSmallIntegerField(
        default=0,
        help_text='Chunks after score filter / dedupe / keyword fallback, before context budget.',
    )
    used_chunk_count = models.PositiveSmallIntegerField(
        default=0,
        help_text='Chunks that fit wholly in the prompt context budget.',
    )
    selected_content_ids = models.JSONField(
        default=list,
        blank=True,
        help_text=(
            'Content IDs chosen for this consultation. New consultations store '
            'exactly one ID. Empty means a legacy consultation that searched '
            'every indexed transcript in the topic.'
        ),
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(
                fields=['topic', 'user', '-created_at'],
                name='content_tcq_topic_user_created',
            ),
        ]

    def __str__(self):
        preview = (self.question or '')[:60]
        return f'TopicChatQuery({self.pk}, topic={self.topic_id}): {preview}'

    @property
    def is_pinned(self):
        return self.pins.exists()


class TopicChatPin(models.Model):
    """
    Publishes one consultation onto one indexed text.

    A consultation is visible to everyone who can view the topic while it has
    at least one pin. Removing the pins hides it again.
    """

    query = models.ForeignKey(
        TopicChatQuery,
        on_delete=models.CASCADE,
        related_name='pins',
    )
    content = models.ForeignKey(
        'Content',
        on_delete=models.CASCADE,
        related_name='topic_chat_pins',
    )
    pinned_by = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='topic_chat_pins',
    )
    pinned_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-pinned_at']
        constraints = [
            models.UniqueConstraint(
                fields=['query', 'content'],
                name='uniq_topic_chat_pin_query_content',
            ),
        ]
        indexes = [
            models.Index(
                fields=['content', 'pinned_at'],
                name='topic_chat_pin_content_at',
            ),
        ]

    def __str__(self):
        return f'TopicChatPin(query={self.query_id}, content={self.content_id})'


class UnlimitedConsultationUser(models.Model):
    """
    Admin allowlist: users exempt from the free-tier daily consultation cap.

    Managed from the staff Consultas dashboard. Staff/superuser alone is not
    enough for unlimited consultations; they must be listed here (or hold a
    future premium entitlement).
    """

    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name='unlimited_consultations',
        help_text='User ID that may create unlimited topic consultations per day.',
    )
    added_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='added_unlimited_consultation_users',
    )
    note = models.CharField(max_length=255, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        verbose_name = 'unlimited consultation user'
        verbose_name_plural = 'unlimited consultation users'

    def __str__(self):
        return f'UnlimitedConsultationUser(user_id={self.user_id})'


class TopicCreationRequest(models.Model):
    """User request to create a new topic; admin must approve title and description first."""
    MAX_PENDING_REQUESTS_PER_USER = 3

    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('APPROVED', 'Approved'),
        ('REJECTED', 'Rejected'),
        ('COMPLETED', 'Completed'),
        ('CANCELLED', 'Cancelled'),
    ]

    requested_by = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name='topic_creation_requests'
    )
    proposed_title = models.CharField(max_length=200)
    proposed_description = models.TextField(blank=True)
    approved_title = models.CharField(max_length=200, blank=True)
    approved_description = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='PENDING')
    reviewed_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='reviewed_topic_creation_requests',
    )
    rejection_reason = models.TextField(blank=True)
    topic = models.ForeignKey(
        Topic,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='creation_request',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status'], name='content_tcr_status_idx'),
            models.Index(fields=['requested_by', 'status'], name='content_tcr_user_status_idx'),
        ]

    def __str__(self):
        return f"{self.requested_by.username}: {self.proposed_title} ({self.status})"

    def cancel(self):
        if self.status != 'PENDING':
            raise ValueError('Solo se pueden cancelar solicitudes pendientes.')
        self.status = 'CANCELLED'
        self.save(update_fields=['status', 'updated_at'])

    def finalize_as_topic(self):
        """Create the Topic for the requester and mark this request COMPLETED."""
        if not self.approved_title:
            raise ValueError('La solicitud no tiene título aprobado.')
        if self.status not in ('APPROVED', 'PENDING'):
            raise ValueError('Solo se puede crear el tema desde una solicitud pendiente o aprobada.')
        if self.topic_id:
            return self.topic

        topic = Topic.objects.create(
            title=self.approved_title,
            description=self.approved_description or '',
            creator=self.requested_by,
            activity_score=0,
        )
        self.status = 'COMPLETED'
        self.topic = topic
        self.save(update_fields=['status', 'topic', 'updated_at'])
        return topic


class TopicTimeline(models.Model):
    # Editorial timeline attached to a topic. Entries carry the narrative; dates are optional.
    topic = models.OneToOneField(Topic, on_delete=models.CASCADE, related_name='timeline')
    title = models.CharField(max_length=200, blank=True)
    description = models.TextField(blank=True)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='created_topic_timelines')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.title or f"Timeline for {self.topic.title}"


class TopicTimelineEntry(models.Model):
    timeline = models.ForeignKey(TopicTimeline, on_delete=models.CASCADE, related_name='entries')
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    order = models.PositiveIntegerField(default=0)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='created_topic_timeline_entries')
    updated_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='updated_topic_timeline_entries')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['order', 'start_date', 'created_at']
        indexes = [
            models.Index(fields=['timeline', 'order'], name='content_tl_entry_order_idx'),
        ]

    def __str__(self):
        return f"{self.timeline.topic.title}: {self.title}"


class TopicTimelineEntryContent(models.Model):
    entry = models.ForeignKey(TopicTimelineEntry, on_delete=models.CASCADE, related_name='entry_contents')
    content = models.ForeignKey(Content, on_delete=models.CASCADE, related_name='timeline_entry_links')
    order = models.PositiveIntegerField(default=0)
    caption = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ['order', 'id']
        unique_together = [['entry', 'content']]
        indexes = [
            models.Index(fields=['entry', 'order'], name='content_tl_entry_content_idx'),
        ]

    def __str__(self):
        return f"{self.entry.title} -> {self.content}"


class TopicTimelineEntrySuggestion(models.Model):
    """User-proposed timeline entry awaiting moderator review."""
    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('ACCEPTED', 'Accepted'),
        ('REJECTED', 'Rejected'),
    ]

    topic = models.ForeignKey(Topic, on_delete=models.CASCADE, related_name='timeline_entry_suggestions')
    suggested_by = models.ForeignKey(User, on_delete=models.CASCADE, related_name='timeline_entry_suggestions')
    reviewed_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='reviewed_timeline_entry_suggestions',
    )
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    message = models.TextField(blank=True)
    rejection_reason = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='PENDING')
    is_duplicate = models.BooleanField(
        default=False,
        help_text='Si ya existe una entrada equivalente en la linea de tiempo.',
    )
    accepted_entry = models.ForeignKey(
        TopicTimelineEntry,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='source_suggestions',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['topic', 'status'], name='content_tl_sugg_topic_st_idx'),
            models.Index(fields=['suggested_by', 'status'], name='content_tl_sugg_user_st_idx'),
        ]

    def __str__(self):
        return (
            f"{self.suggested_by.username} suggested timeline entry "
            f"\"{self.title}\" for {self.topic.title} - {self.status}"
        )


class TopicTimelineEntrySuggestionContent(models.Model):
    suggestion = models.ForeignKey(
        TopicTimelineEntrySuggestion,
        on_delete=models.CASCADE,
        related_name='suggested_contents',
    )
    content = models.ForeignKey(Content, on_delete=models.CASCADE, related_name='timeline_entry_suggestion_links')
    order = models.PositiveIntegerField(default=0)
    caption = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ['order', 'id']
        unique_together = [['suggestion', 'content']]

    def __str__(self):
        return f"{self.suggestion.title} -> {self.content}"


class TopicTimelineEntryContentSuggestion(models.Model):
    """User-proposed link of content to an existing timeline entry."""
    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('ACCEPTED', 'Accepted'),
        ('REJECTED', 'Rejected'),
    ]

    topic = models.ForeignKey(
        Topic,
        on_delete=models.CASCADE,
        related_name='timeline_entry_content_suggestions',
    )
    entry = models.ForeignKey(
        TopicTimelineEntry,
        on_delete=models.CASCADE,
        related_name='content_link_suggestions',
    )
    content = models.ForeignKey(
        Content,
        on_delete=models.CASCADE,
        related_name='timeline_entry_content_suggestions',
    )
    suggested_by = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='timeline_entry_content_suggestions',
    )
    reviewed_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='reviewed_timeline_entry_content_suggestions',
    )
    message = models.TextField(blank=True)
    rejection_reason = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='PENDING')
    is_duplicate = models.BooleanField(
        default=False,
        help_text='Si el contenido ya esta vinculado a esta entrada.',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        unique_together = [['entry', 'content', 'suggested_by']]
        indexes = [
            models.Index(fields=['topic', 'status'], name='content_tl_ecs_topic_st_idx'),
            models.Index(fields=['entry', 'status'], name='content_tl_ecs_entry_st_idx'),
            models.Index(fields=['suggested_by', 'status'], name='content_tl_ecs_user_st_idx'),
        ]

    def __str__(self):
        return (
            f"{self.suggested_by.username} suggested linking "
            f"{self.content} to entry \"{self.entry.title}\" - {self.status}"
        )


class ModerationLog(models.Model):
    # Tracks moderation actions like deletions or reports performed by moderators on content.

    ACTION_CHOICES = [
        ('DELETE', 'Delete'),
        ('REPORT', 'Report')
    ]
    moderator = models.ForeignKey(User, on_delete=models.CASCADE, related_name='moderation_actions')
    content = models.ForeignKey(Content, on_delete=models.CASCADE, related_name='moderation_logs')
    action = models.CharField(max_length=10, choices=ACTION_CHOICES)
    description = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.action} by {self.moderator.username} on {self.content.title} at {self.created_at}"


class TopicModeratorInvitation(models.Model):
    # Tracks moderator invitations for topics, allowing users to accept or decline.
    
    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('ACCEPTED', 'Accepted'),
        ('DECLINED', 'Declined'),
        ('CANCELLED', 'Cancelled'),
    ]
    
    topic = models.ForeignKey(Topic, on_delete=models.CASCADE, related_name='moderator_invitations')
    invited_user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='topic_moderator_invitations')
    invited_by = models.ForeignKey(User, on_delete=models.CASCADE, related_name='sent_topic_moderator_invitations')
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='PENDING')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    message = models.TextField(blank=True, null=True, help_text="Optional message from creator")
    
    class Meta:
        unique_together = [['topic', 'invited_user']]
        ordering = ['-created_at']
    
    def __str__(self):
        return f"Invitation to {self.invited_user.username} for topic {self.topic.title} - {self.status}"
    
    def accept(self):
        """Accept the invitation and add user as moderator"""
        if self.status != 'PENDING':
            raise ValueError("Can only accept pending invitations")
        self.topic.moderators.add(self.invited_user)
        self.status = 'ACCEPTED'
        self.save()
    
    def decline(self):
        """Decline the invitation"""
        if self.status != 'PENDING':
            raise ValueError("Can only decline pending invitations")
        self.status = 'DECLINED'
        self.save()


class ContentSuggestion(models.Model):
    """Tracks content suggestions made by users for topics. Moderators can accept or reject them."""
    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('ACCEPTED', 'Accepted'),
        ('REJECTED', 'Rejected'),
    ]
    
    topic = models.ForeignKey(Topic, on_delete=models.CASCADE, related_name='content_suggestions')
    content = models.ForeignKey(Content, on_delete=models.CASCADE, related_name='topic_suggestions')
    suggested_by = models.ForeignKey(User, on_delete=models.CASCADE, related_name='content_suggestions')
    reviewed_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='reviewed_suggestions')
    
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='PENDING')
    message = models.TextField(blank=True, null=True, help_text="Justificación o mensaje del sugeridor")
    rejection_reason = models.TextField(blank=True, null=True, help_text="Razón de rechazo del moderador")
    
    is_duplicate = models.BooleanField(default=False, help_text="Si el contenido ya está en el tema")
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    
    class Meta:
        unique_together = [['topic', 'content', 'suggested_by']]
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['topic', 'status'], name='content_con_topic_i_047fd0_idx'),
            models.Index(fields=['suggested_by', 'status'], name='content_con_suggest_770e6e_idx'),
        ]
    
    def __str__(self):
        return f"{self.suggested_by.username} suggested {self.content.original_title} for {self.topic.title} - {self.status}"


class FileSuggestion(models.Model):
    """User-proposed file attachment for URL-based content."""
    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('ACCEPTED', 'Accepted'),
        ('REJECTED', 'Rejected'),
    ]

    content = models.ForeignKey(Content, on_delete=models.CASCADE, related_name='file_suggestions')
    suggested_by = models.ForeignKey(User, on_delete=models.CASCADE, related_name='file_suggestions')
    reviewed_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True, related_name='reviewed_file_suggestions'
    )

    file = models.FileField(upload_to=file_suggestion_upload_path, blank=True, null=True)
    file_size = models.PositiveBigIntegerField(blank=True, null=True)
    message = models.TextField(blank=True, null=True)
    rejection_reason = models.TextField(blank=True, null=True)

    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='PENDING')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['content', 'status'], name='content_fil_content_32a911_idx'),
            models.Index(fields=['suggested_by', 'status'], name='content_fil_suggest_bb8121_idx'),
        ]

    def __str__(self):
        return f"{self.suggested_by.username} file suggestion for content {self.content_id} - {self.status}"


class Publication(models.Model):    
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='publications')
    content_profile = models.ForeignKey(ContentProfile, on_delete=models.CASCADE, related_name='publications', null=True, blank=True)
    text_content = models.TextField()
    status = models.CharField(max_length=20, choices=[
        ('DRAFT', 'Draft'),
        ('PUBLISHED', 'Published'),
        ('ARCHIVED', 'Archived')
    ], default='PUBLISHED')
    published_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    deleted = models.BooleanField(default=False)

    class Meta:
        ordering = ['-published_at']

    def __str__(self):
        if self.content_profile:
            return f"Publication: {self.content_profile.display_title} by {self.user.username}" 
        else:
            return f"Publication (by {self.user.username})"

    @property
    def vote_count(self):
        """Get the current vote count"""
        VoteCount = apps.get_model('votes', 'VoteCount')
        content_type = ContentType.objects.get_for_model(self)
        vote_count = VoteCount.objects.filter(
            content_type=content_type,
            object_id=self.id
        ).first()
        return vote_count.vote_count if vote_count else 0

    def get_user_vote(self, user):
        """Get the user's vote status"""
        Vote = apps.get_model('votes', 'Vote')
        content_type = ContentType.objects.get_for_model(self)
        vote = Vote.objects.filter(
            user=user,
            content_type=content_type,
            object_id=self.id
        ).first()
        return vote.value if vote else 0

