from django.db import models
from django.db.models.signals import pre_delete
from django.contrib.auth.models import User
from content.models import Content
from django.apps import apps
from django.contrib.contenttypes.models import ContentType
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator, URLValidator

from content.models import ContentProfile


def upload_knowledge_path_image(instance, filename):
    # Generate path: knowledge_path_images/path_<id>_<filename>
    import os
    name, ext = os.path.splitext(filename)

    # Truncate filename if it's too long (keep it reasonable)
    max_name_length = 80  # Increased limit since we increased max_length to 255

    if len(name) > max_name_length:
        name = name[:max_name_length]

    safe_filename = f"{name}{ext}"

    if hasattr(instance, 'id') and instance.id:
        return f"knowledge_path_images/path_{instance.id}_{safe_filename}"
    else:
        # For new instances, use a temporary path
        return f"knowledge_path_images/temp_{safe_filename}"


def knowledge_path_image_preview_path(instance, filename):
    """Downsized WebP for knowledge path list cards."""
    return f"knowledge_path_images/path_{instance.id}_preview.webp"


def upload_proposal_image(instance, filename):
    """Cover image for a crowdfunded investigation. Same storage rules as a path."""
    import os
    name, ext = os.path.splitext(filename)
    if len(name) > 80:
        name = name[:80]
    if getattr(instance, 'id', None):
        return f"knowledge_path_images/proposal_{instance.id}_{name}{ext}"
    return f"knowledge_path_images/temp_{name}{ext}"


def proposal_image_preview_path(instance, filename):
    """Downsized WebP for crowdfunded investigation list cards."""
    return f"knowledge_path_images/proposal_{instance.id}_preview.webp"


class KnowledgePath(models.Model):
    """Editable knowledge path, not an immutable certified published version.

    The planned Ethereum integration must snapshot this knowledge path and its
    ordered nodes before binding learner progress to a published version. Later
    edits must not change the curriculum referenced by an issued certificate.
    See docs/hackathon/hackathon-ethereum-credentials.md and
    docs/hackathon/knowledge-path-snapshot-schema.md.
    """
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True, null=True)
    author = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name='created_paths')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    image = models.ImageField(
        upload_to=upload_knowledge_path_image,
        null=True,
        blank=True,
        max_length=255,  # Increase max length to handle longer filenames
        help_text="Cover image for the knowledge path"
    )
    image_preview = models.ImageField(
        upload_to=knowledge_path_image_preview_path,
        null=True,
        blank=True,
        max_length=255,
        help_text="Auto-generated downsized cover for list/card views.",
    )
    image_focal_x = models.FloatField(default=0.5, blank=True)
    image_focal_y = models.FloatField(default=0.5, blank=True)
    is_visible = models.BooleanField(default=False, help_text="Whether this knowledge path is visible to other users")
    certificates_enabled = models.BooleanField(
        default=False,
        help_text="Whether learners can request a completion certificate for this path",
    )
    reference_price = models.FloatField(
        default=0,
        blank=True,
        null=True,
        help_text="Price in USD. 0 or null means the path is free.",
    )
    sales_enabled = models.BooleanField(
        default=True,
        help_text="Staff: allow buyers to purchase this path when it has a price.",
    )

    class Meta:
        app_label = 'knowledge_paths'

    @property
    def is_paid_path(self):
        return bool(self.reference_price and self.reference_price > 0)

    @property
    def is_for_sale(self):
        """Paid path that staff currently allows buyers to purchase."""
        return self.is_paid_path and self.sales_enabled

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

    def can_be_visible(self):
        """Check if the knowledge path can be made visible (needs at least 1 node)"""
        return self.nodes.count() >= 1

    def ensure_visibility_consistency(self):
        """Ensure visibility is consistent with node count"""
        if not self.can_be_visible() and self.is_visible:
            self.is_visible = False
            self.save(update_fields=['is_visible'])

    def save(self, *args, **kwargs):
        """Override save to handle temporary image files"""
        # Check if we have a temporary image that needs to be moved
        if self.image and 'temp_' in str(self.image):
            import os
            from django.core.files.storage import default_storage

            # Get the current temporary path
            temp_path = str(self.image)

            # Create the new path with the actual ID
            filename = os.path.basename(temp_path)
            if filename.startswith('temp_'):
                filename = filename[5:]  # Remove 'temp_' prefix

            new_path = f"knowledge_path_images/path_{self.id}_{filename}"

            # Move the file to the new location
            if default_storage.exists(temp_path):
                with default_storage.open(temp_path, 'rb') as source:
                    self.image.save(new_path, source, save=False)

                # Delete the temporary file
                default_storage.delete(temp_path)

        super().save(*args, **kwargs)

    def __str__(self):
        return self.title

    def update_vote_count(self, new_votes=1):
        self.votes = models.F('votes') + new_votes
        self.save()
        self.refresh_from_db()

    def delete(self, *args, **kwargs):
        if self.image_preview:
            self.image_preview.delete(save=False)
        if self.image:
            self.image.delete(save=False)
        super().delete(*args, **kwargs)


class Node(models.Model):
    """Editable lesson whose full title, description and order belong in a snapshot.

    ContentProfile links resolve live content; certification must instead retain
    version-specific archived material references. Quiz content is outside the
    hackathon knowledge-path digest; see docs/hackathon/knowledge-path-snapshot-schema.md.
    """
    MEDIA_TYPES = [
        ('VIDEO', 'Video'),
        ('AUDIO', 'Audio'),
        ('TEXT', 'Text'),
        ('IMAGE', 'Image')
    ]
    knowledge_path = models.ForeignKey(KnowledgePath, on_delete=models.CASCADE, related_name='nodes')
    content_profile = models.ForeignKey(ContentProfile, on_delete=models.CASCADE, null=True, blank=True)
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True, null=True)
    order = models.PositiveIntegerField(default=0)
    media_type = models.CharField(max_length=20, choices=MEDIA_TYPES)
    # Author estimate of how long the node takes. Null until the author sets it.
    # Distinct from Content.duration_ms, which is playback length of the media.
    estimated_minutes = models.PositiveIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1), MaxValueValidator(43200)],
        help_text=(
            'Estimated minutes to complete this node, including reading, watching, '
            'and the quiz. Null when the author has not set an estimate. '
            'Maximum 43200 (30 days).'
        ),
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        app_label = 'knowledge_paths'
        ordering = ['order']
        unique_together = [['knowledge_path', 'order']]

    def save(self, *args, **kwargs):
        if not self.order:
            last_order = Node.objects.filter(knowledge_path=self.knowledge_path).aggregate(
                models.Max('order'))['order__max']
            self.order = (last_order or 0) + 1
        super().save(*args, **kwargs)
        # Ensure visibility consistency after saving
        self.knowledge_path.ensure_visibility_consistency()

    def __str__(self):
        return f"{self.title} ({self.get_media_type_display()})"

    def get_preceding_node(self):
        """
        Retrieve the preceding node in the knowledge path based on the order.
        
        Returns:
            Node: The preceding node if it exists, otherwise None.
        """
        return Node.objects.filter(
            knowledge_path=self.knowledge_path,
            order__lt=self.order
        ).order_by('-order').first()

    def get_next_node(self):
        """Get the next node in the knowledge path based on order"""
        return Node.objects.filter(
            knowledge_path=self.knowledge_path,
            order__gt=self.order
        ).order_by('order').first()

    def delete(self, *args, **kwargs):
        """Override delete to ensure visibility consistency"""
        knowledge_path = self.knowledge_path
        super().delete(*args, **kwargs)
        # Ensure visibility consistency after deletion
        knowledge_path.ensure_visibility_consistency()


class NodeOptionalContent(models.Model):
    """Extra reading on a node. It does not count toward path completion.

    ``internal`` points at a saved Academia Blockchain ``Content`` row.
    ``external`` is only a website URL and does not create a ``Content`` row.
    Likes and comments attach to this row, not to the saved content.
    """

    KIND_INTERNAL = 'internal'
    KIND_EXTERNAL = 'external'
    KIND_CHOICES = (
        (KIND_INTERNAL, 'Academia Blockchain'),
        (KIND_EXTERNAL, 'Website'),
    )

    node = models.ForeignKey(
        Node,
        on_delete=models.CASCADE,
        related_name='optional_contents',
    )
    kind = models.CharField(max_length=16, choices=KIND_CHOICES)
    content = models.ForeignKey(
        Content,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='node_optional_contents',
    )
    url = models.URLField(max_length=2000, blank=True, default='')
    title = models.CharField(max_length=200)
    order = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        app_label = 'knowledge_paths'
        ordering = ['order', 'id']
        constraints = [
            models.UniqueConstraint(
                fields=['node', 'order'],
                name='kp_opt_content_node_order_uniq',
            ),
            models.UniqueConstraint(
                fields=['node', 'content'],
                condition=models.Q(content__isnull=False),
                name='kp_opt_content_node_content_uniq',
            ),
            models.CheckConstraint(
                check=(
                    models.Q(kind='internal', content__isnull=False, url='')
                    | models.Q(kind='external', content__isnull=True, url__gt='')
                ),
                name='kp_opt_content_kind_shape',
            ),
        ]

    def __str__(self):
        return f'{self.title} ({self.kind})'

    def clean(self):
        errors = {}
        title = (self.title or '').strip()
        if not title:
            errors['title'] = 'Each optional item needs a title.'
        elif len(title) > 200:
            errors['title'] = 'The title is too long.'

        if self.kind == self.KIND_INTERNAL:
            if not self.content_id:
                errors['content'] = 'Choose content from your library.'
            if (self.url or '').strip():
                errors['url'] = 'Saved content cannot also have a website URL.'
        elif self.kind == self.KIND_EXTERNAL:
            if self.content_id:
                errors['content'] = 'A website link cannot also point at saved content.'
            url = (self.url or '').strip()
            if not url:
                errors['url'] = 'A website link needs a URL.'
            else:
                try:
                    URLValidator()(url)
                except ValidationError:
                    errors['url'] = 'Enter a valid URL.'
        else:
            errors['kind'] = 'Optional content must be saved content or a website link.'

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.title = (self.title or '').strip()
        self.url = (self.url or '').strip()
        if self.kind == self.KIND_INTERNAL:
            self.url = ''
        super().save(*args, **kwargs)


def _delete_optional_content_reactions(sender, instance, **kwargs):
    """Drop likes and comments stored against this optional item."""
    if not instance.pk:
        return
    content_type = ContentType.objects.get_for_model(sender)
    Vote = apps.get_model('votes', 'Vote')
    VoteCount = apps.get_model('votes', 'VoteCount')
    Comment = apps.get_model('comments', 'Comment')
    Vote.objects.filter(content_type=content_type, object_id=instance.pk).delete()
    VoteCount.objects.filter(content_type=content_type, object_id=instance.pk).delete()
    Comment.objects.filter(content_type=content_type, object_id=instance.pk).delete()


pre_delete.connect(
    _delete_optional_content_reactions,
    sender=NodeOptionalContent,
)


class NodeOptionalContentReview(models.Model):
    """The student checked that they reviewed one optional item.

    The row is the checkbox. Deleting it unchecks the item. It does not
    complete the node.
    """

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='optional_content_reviews',
    )
    optional_content = models.ForeignKey(
        NodeOptionalContent,
        on_delete=models.CASCADE,
        related_name='reviews',
    )
    reviewed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = 'knowledge_paths'
        constraints = [
            models.UniqueConstraint(
                fields=['user', 'optional_content'],
                name='kp_opt_review_user_item_uniq',
            ),
        ]

    def __str__(self):
        return f'{self.user_id} reviewed optional content {self.optional_content_id}'


class KnowledgePathPurchase(models.Model):
    """Entitlement for a user who buys access to a paid knowledge path."""

    PAYMENT_STATUS_CHOICES = (
        ('PENDING', 'Pending'),
        ('PAID', 'Paid'),
        ('REFUNDED', 'Refunded'),
    )

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='knowledge_path_purchases')
    knowledge_path = models.ForeignKey(
        KnowledgePath,
        on_delete=models.CASCADE,
        related_name='purchases',
    )
    payment_status = models.CharField(
        max_length=20,
        choices=PAYMENT_STATUS_CHOICES,
        default='PENDING',
    )
    price_amount = models.FloatField(help_text='USD price snapshot at purchase time')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        app_label = 'knowledge_paths'
        unique_together = [['user', 'knowledge_path']]
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.user_id} → path {self.knowledge_path_id} ({self.payment_status})'

    @property
    def is_paid(self):
        return self.payment_status == 'PAID'


class PublishedKnowledgePathSnapshot(models.Model):
    """Immutable admin-published knowledge-path snapshot (hackathon Phase 2).

    ``document_text`` stores the exact RFC 8785 JCS canonical JSON (as text)
    whose SHA-256 is ``digest``. Use TextField rather than JSONField so the
    exact hashed bytes are preserved without JSON round-trip differences.
    Snapshots are created only by staff from the dashboard — not on path
    create/publish/visibility changes.
    """

    knowledge_path = models.ForeignKey(
        KnowledgePath,
        on_delete=models.CASCADE,
        related_name='published_snapshots',
    )
    version = models.PositiveIntegerField()
    schema_version = models.CharField(max_length=64)
    document_text = models.TextField(
        help_text='Exact JCS canonical JSON UTF-8 text that was hashed.',
    )
    digest = models.CharField(
        max_length=64,
        help_text='SHA-256 hex digest of document_text UTF-8 bytes.',
    )
    published_at = models.DateTimeField(auto_now_add=True)
    published_by = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        related_name='published_knowledge_path_snapshots',
    )

    class Meta:
        app_label = 'knowledge_paths'
        ordering = ['-version']
        unique_together = [['knowledge_path', 'version']]
        indexes = [
            models.Index(fields=['digest'], name='kp_snapshot_digest_idx'),
        ]

    def __str__(self):
        return (
            f'path {self.knowledge_path_id} v{self.version} '
            f'({(self.digest or "")[:12]})'
        )

    def save(self, *args, **kwargs):
        if self.pk is not None:
            raise ValueError(
                'PublishedKnowledgePathSnapshot rows are immutable; '
                'create a new version instead of updating.'
            )
        super().save(*args, **kwargs)

    @property
    def document(self):
        """Parse canonical JSON for API display (logical object)."""
        import json
        return json.loads(self.document_text)


class KnowledgePathSnapshotAnchor(models.Model):
    """Bitcoin OP_RETURN proof for a published knowledge-path snapshot digest.

    The hashed curriculum document stays on ``PublishedKnowledgePathSnapshot``;
    this row tracks out-of-band chain state (never written into the JCS).
    Payload: ASCII prefix ``ACBC2`` + 32-byte SHA-256 of the snapshot digest.
    Reuses the same broadcast helpers as ``TranscriptAnchor`` (prefix ``ACBC1``).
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

    DEFAULT_OP_RETURN_PREFIX = 'ACBC2'

    snapshot = models.OneToOneField(
        PublishedKnowledgePathSnapshot,
        on_delete=models.CASCADE,
        related_name='bitcoin_anchor',
    )
    digest = models.CharField(
        max_length=64,
        help_text='SHA-256 hex digest copied from the published snapshot at anchor time.',
    )
    op_return_prefix = models.CharField(
        max_length=16,
        default=DEFAULT_OP_RETURN_PREFIX,
        help_text='ASCII prefix prepended to digest bytes in the Bitcoin OP_RETURN.',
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
        related_name='knowledge_path_snapshot_anchors',
    )
    metadata = models.JSONField(
        default=dict,
        blank=True,
        help_text='Flexible extras (explorer URLs, raw receipts, etc.).',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        app_label = 'knowledge_paths'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['digest'], name='kp_snap_anchor_digest_idx'),
            models.Index(fields=['btc_txid'], name='kp_snap_anchor_btc_idx'),
            models.Index(fields=['status', 'created_at'], name='kp_snap_anchor_status_idx'),
        ]

    def __str__(self):
        short = (self.digest or '')[:12]
        return (
            f'KPSnapshotAnchor path={self.snapshot.knowledge_path_id} '
            f'v{self.snapshot.version} {short}… [{self.status}]'
        )

    @property
    def is_btc_confirmed(self):
        return self.status == self.STATUS_ANCHORED and bool(self.btc_txid)

    def build_op_return_payload_hex(self):
        """prefix (ASCII) + raw 32-byte digest → hex string for OP_RETURN data."""
        if not self.digest or len(self.digest) != 64:
            raise ValueError('digest must be a 64-char SHA-256 hex digest')
        prefix = (self.op_return_prefix or self.DEFAULT_OP_RETURN_PREFIX).encode('ascii')
        digest = bytes.fromhex(self.digest)
        return (prefix + digest).hex()


class PathProposal(models.Model):
    """A crowdfunded investigation.

    It can collect funds before any knowledge path exists. After the goal is
    reached, the author can link one of their knowledge paths. The pledge
    receipt does not control that path.
    """

    STATUS_DRAFT = 'draft'
    STATUS_OPEN = 'open'
    STATUS_FUNDED = 'funded'
    STATUS_CLAIMED = 'claimed'
    STATUS_EXPIRED = 'expired'
    STATUS_CANCELLED = 'cancelled'
    STATUS_CHOICES = (
        (STATUS_DRAFT, 'Draft'),
        (STATUS_OPEN, 'Open'),
        (STATUS_FUNDED, 'Funded'),
        (STATUS_CLAIMED, 'Claimed'),
        (STATUS_EXPIRED, 'Expired'),
        (STATUS_CANCELLED, 'Cancelled'),
    )

    knowledge_path = models.OneToOneField(
        KnowledgePath,
        on_delete=models.SET_NULL,
        related_name='funding_proposal',
        null=True,
        blank=True,
    )
    author = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        related_name='path_proposals',
    )
    frozen_title = models.CharField(max_length=200, blank=True)
    frozen_pitch = models.TextField(blank=True)
    goal_sats = models.BigIntegerField()
    deadline = models.DateTimeField()
    author_payout_address = models.CharField(max_length=128, blank=True)
    image = models.ImageField(
        upload_to=upload_proposal_image,
        null=True,
        blank=True,
        max_length=255,
        help_text="Cover image for the crowdfunded investigation",
    )
    image_preview = models.ImageField(
        upload_to=proposal_image_preview_path,
        null=True,
        blank=True,
        max_length=255,
        help_text="Auto-generated downsized cover for list/card views.",
    )
    image_focal_x = models.FloatField(default=0.5, blank=True)
    image_focal_y = models.FloatField(default=0.5, blank=True)
    terms_hash = models.CharField(max_length=64, blank=True)
    status = models.CharField(
        max_length=16,
        choices=STATUS_CHOICES,
        default=STATUS_DRAFT,
        db_index=True,
    )
    raised_sats = models.BigIntegerField(default=0)
    campaign_txid = models.CharField(max_length=64, blank=True)
    campaign_vout = models.PositiveIntegerField(null=True, blank=True)
    contract_address = models.CharField(max_length=128, blank=True)
    token_category = models.CharField(max_length=64, blank=True)
    settlement_txid = models.CharField(max_length=64, blank=True)
    deleted = models.BooleanField(
        default=False,
        help_text='Hidden from the site. The row stays so pledges and the campaign record remain.',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        app_label = 'knowledge_paths'
        ordering = ['-created_at']
        verbose_name = 'crowdfunded investigation'
        verbose_name_plural = 'crowdfunded investigations'
        constraints = [
            models.CheckConstraint(
                check=models.Q(goal_sats__gt=0),
                name='kp_proposal_goal_positive',
            ),
            models.CheckConstraint(
                check=models.Q(raised_sats__gte=0),
                name='kp_proposal_raised_nonneg',
            ),
        ]
        indexes = [
            models.Index(fields=['status', 'deadline'], name='kp_proposal_status_dl_idx'),
        ]

    def __str__(self):
        return f'PathProposal {self.pk} [{self.status}] goal={self.goal_sats}'

    def delete(self, *args, **kwargs):
        if self.image_preview:
            self.image_preview.delete(save=False)
        if self.image:
            self.image.delete(save=False)
        super().delete(*args, **kwargs)


class PathPledge(models.Model):
    """One supporter output indexed from the campaign chain.

    The NFT outpoint is the reclaim ticket. Django stores it so the app can
    list pledges. The wallet that holds the NFT is the claimant.
    """

    STATUS_PENDING = 'pending'
    STATUS_CONFIRMED = 'confirmed'
    STATUS_REFUNDED = 'refunded'
    STATUS_SETTLED = 'settled'
    STATUS_CHOICES = (
        (STATUS_PENDING, 'Pending'),
        (STATUS_CONFIRMED, 'Confirmed'),
        (STATUS_REFUNDED, 'Refunded'),
        (STATUS_SETTLED, 'Settled'),
    )

    proposal = models.ForeignKey(
        PathProposal,
        on_delete=models.CASCADE,
        related_name='pledges',
    )
    user = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='path_pledges',
    )
    wallet_address = models.CharField(max_length=128)
    amount_sats = models.BigIntegerField()
    pledge_txid = models.CharField(max_length=64)
    vout = models.PositiveIntegerField()
    nft_category = models.CharField(max_length=64)
    nft_commitment = models.CharField(max_length=80)
    nft_txid = models.CharField(max_length=64)
    nft_vout = models.PositiveIntegerField()
    status = models.CharField(
        max_length=16,
        choices=STATUS_CHOICES,
        default=STATUS_PENDING,
        db_index=True,
    )
    refund_txid = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        app_label = 'knowledge_paths'
        ordering = ['created_at']
        verbose_name = 'crowdfunded investigation pledge'
        verbose_name_plural = 'crowdfunded investigation pledges'
        constraints = [
            models.CheckConstraint(
                check=models.Q(amount_sats__gt=0),
                name='kp_pledge_amount_positive',
            ),
            models.UniqueConstraint(
                fields=['pledge_txid', 'vout'],
                name='kp_pledge_outpoint_uniq',
            ),
            models.UniqueConstraint(
                fields=['nft_txid', 'nft_vout'],
                name='kp_pledge_nft_outpoint_uniq',
            ),
        ]
        indexes = [
            models.Index(fields=['proposal', 'status'], name='kp_pledge_proposal_status'),
        ]

    def __str__(self):
        return (
            f'PathPledge {self.pk} proposal={self.proposal_id} '
            f'{self.amount_sats} sats [{self.status}]'
        )

