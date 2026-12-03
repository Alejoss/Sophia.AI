from decimal import Decimal

from django.db import models
from django.db.models import Q
from django.utils import timezone


class CryptoPayment(models.Model):
    """Tracks a NOWPayments invoice/payment linked to exactly one entitlement."""

    PAY_CURRENCIES = (
        ('bch', 'Bitcoin Cash'),
        ('xmr', 'Monero'),
    )

    STATUS_CHOICES = (
        ('waiting', 'Waiting'),
        ('confirming', 'Confirming'),
        ('confirmed', 'Confirmed'),
        ('sending', 'Sending'),
        ('partially_paid', 'Partially paid'),
        ('finished', 'Finished'),
        ('failed', 'Failed'),
        ('refunded', 'Refunded'),
        ('expired', 'Expired'),
    )

    event_registration = models.ForeignKey(
        'events.EventRegistration',
        on_delete=models.CASCADE,
        related_name='crypto_payments',
        null=True,
        blank=True,
    )
    path_purchase = models.ForeignKey(
        'knowledge_paths.KnowledgePathPurchase',
        on_delete=models.CASCADE,
        related_name='crypto_payments',
        null=True,
        blank=True,
    )
    anchor_request = models.ForeignKey(
        'content.TranscriptAnchorRequest',
        on_delete=models.CASCADE,
        related_name='crypto_payments',
        null=True,
        blank=True,
    )
    token_purchase = models.ForeignKey(
        'payments.TokenPurchase',
        on_delete=models.CASCADE,
        related_name='crypto_payments',
        null=True,
        blank=True,
    )
    course_purchase = models.ForeignKey(
        'payments.CoursePurchase',
        on_delete=models.CASCADE,
        related_name='crypto_payments',
        null=True,
        blank=True,
    )
    transcript_generation = models.ForeignKey(
        'content.TranscriptGenerationRequest',
        on_delete=models.CASCADE,
        related_name='crypto_payments',
        null=True,
        blank=True,
    )
    order_id = models.CharField(max_length=128, unique=True)
    nowpayments_payment_id = models.BigIntegerField(null=True, blank=True, db_index=True)
    pay_currency = models.CharField(max_length=16, blank=True, default='')
    price_amount = models.FloatField()
    price_currency = models.CharField(max_length=10, default='usd')
    pay_amount = models.DecimalField(max_digits=24, decimal_places=12, null=True, blank=True)
    pay_address = models.CharField(max_length=256, blank=True)
    payment_status = models.CharField(max_length=32, choices=STATUS_CHOICES, default='waiting')
    invoice_url = models.URLField(max_length=512, blank=True)
    actually_paid = models.DecimalField(max_digits=24, decimal_places=12, null=True, blank=True)
    provider_payload = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.CheckConstraint(
                check=(
                    Q(
                        event_registration__isnull=False,
                        path_purchase__isnull=True,
                        anchor_request__isnull=True,
                        token_purchase__isnull=True,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=True,
                    )
                    | Q(
                        event_registration__isnull=True,
                        path_purchase__isnull=False,
                        anchor_request__isnull=True,
                        token_purchase__isnull=True,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=True,
                    )
                    | Q(
                        event_registration__isnull=True,
                        path_purchase__isnull=True,
                        anchor_request__isnull=False,
                        token_purchase__isnull=True,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=True,
                    )
                    | Q(
                        event_registration__isnull=True,
                        path_purchase__isnull=True,
                        anchor_request__isnull=True,
                        token_purchase__isnull=False,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=True,
                    )
                    | Q(
                        event_registration__isnull=True,
                        path_purchase__isnull=True,
                        anchor_request__isnull=True,
                        token_purchase__isnull=True,
                        course_purchase__isnull=False,
                        transcript_generation__isnull=True,
                    )
                    | Q(
                        event_registration__isnull=True,
                        path_purchase__isnull=True,
                        anchor_request__isnull=True,
                        token_purchase__isnull=True,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=False,
                    )
                ),
                name='cryptopayment_exactly_one_target',
            ),
        ]

    def __str__(self):
        label = self.pay_currency.upper() if self.pay_currency else 'NOWPayments'
        return f'{self.order_id} ({label}) — {self.payment_status}'

    @property
    def is_paid(self):
        """True when NOWPayments reports finished (funds in merchant wallet)."""
        return self.payment_status == 'finished'

    @property
    def buyer(self):
        if self.event_registration_id:
            return self.event_registration.user
        if self.path_purchase_id:
            return self.path_purchase.user
        if self.anchor_request_id:
            return self.anchor_request.requester
        if self.token_purchase_id:
            return self.token_purchase.user
        if self.course_purchase_id:
            return self.course_purchase.user
        if self.transcript_generation_id:
            return self.transcript_generation.requester
        return None


class CourseStatus(models.TextChoices):
    DRAFT = 'draft', 'Draft'
    ACTIVE = 'active', 'Active'
    CLOSED = 'closed', 'Closed'


class Course(models.Model):
    """A course offered for sale. The price lives on this row.

    Like a reading club, a course can point at one knowledge path, one
    topic, and several live events. Those links do not replace the course price.
    The student hub lives at /cursos/{code}/aula. It has no Telegram group.
    """

    code = models.SlugField(max_length=64, unique=True)
    title = models.CharField(max_length=200)
    price_usd = models.FloatField(
        default=0,
        help_text='Precio en USD. 0 significa que el curso no está a la venta.',
    )
    sales_enabled = models.BooleanField(
        default=True,
        help_text='Permite cobrar este curso cuando tiene precio.',
    )
    public_landing = models.BooleanField(
        default=False,
        help_text=(
            'This course has a public page at /cursos/{code}. '
            'Event creators can attach a live event to that page.'
        ),
    )
    knowledge_path = models.ForeignKey(
        'knowledge_paths.KnowledgePath',
        on_delete=models.PROTECT,
        related_name='courses',
        null=True,
        blank=True,
        help_text='Optional path whose missions belong to this course.',
    )
    topic = models.ForeignKey(
        'content.Topic',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='courses',
        help_text='Tema de investigación vinculado a este curso.',
    )
    description = models.TextField(blank=True)
    cover_image = models.ImageField(upload_to='course_covers/', null=True, blank=True)
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(
        max_length=20,
        choices=CourseStatus.choices,
        default=CourseStatus.ACTIVE,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['title']

    def __str__(self):
        return self.title

    @property
    def is_for_sale(self):
        return bool(self.sales_enabled and self.price_usd and self.price_usd > 0)

    @property
    def landing_path(self):
        """Public URL this event destination opens. Empty until it is published."""
        if not self.public_landing:
            return ''
        if self.code == 'crowdfunded-investigations':
            return '/knowledge_path/funding'
        return f'/cursos/{self.code}'

    @property
    def aula_path(self):
        return f'/cursos/{self.code}/aula'

    def has_started(self, now=None):
        """True once the cycle is open. An active course without a start date has not started."""
        now = now or timezone.now()
        if self.status == CourseStatus.CLOSED:
            return True
        if self.status != CourseStatus.ACTIVE or not self.starts_at:
            return False
        return self.starts_at <= now

    def user_is_enrolled(self, user):
        if not user or not getattr(user, 'is_authenticated', False):
            return False
        return self.purchases.filter(user=user, payment_status='PAID').exists()

    def user_can_manage(self, user):
        """Classroom management is staff-only, the same rule as a reading club."""
        if not user or not getattr(user, 'is_authenticated', False):
            return False
        return bool(user.is_staff or user.is_superuser)

    def user_can_enter(self, user):
        if not user or not getattr(user, 'is_authenticated', False):
            return False
        if self.user_can_manage(user):
            return True
        return self.user_is_enrolled(user)

    def user_can_open_aula(self, user):
        """Staff can preview before the start date. Students enter once it has started."""
        if not self.user_can_enter(user):
            return False
        if user.is_staff or user.is_superuser:
            return True
        return self.has_started()

    def display_description(self):
        """Description the editor and the classroom should show.

        The course's own text wins. Courses created before this field existed
        kept that text on the knowledge path, the topic, or the linked event.
        """
        stored = (self.description or '').strip()
        if stored:
            return self.description
        path = self.knowledge_path if self.knowledge_path_id else None
        if path and (path.description or '').strip():
            return path.description
        topic = self.topic if self.topic_id else None
        if topic and (topic.description or '').strip():
            return topic.description
        matches = []
        others = []
        title = (self.title or '').strip()
        for link in self.course_events.all():
            event = link.event
            if getattr(event, 'deleted', False):
                continue
            if not (event.description or '').strip():
                continue
            if title and (event.title or '').strip() == title:
                matches.append(event)
            else:
                others.append(event)
        pool = matches or others
        if not pool:
            return ''
        pool.sort(key=lambda event: (
            event.date_start is None,
            event.date_start.timestamp() if event.date_start else 0,
            event.pk or 0,
        ))
        return pool[0].description


class CourseEvent(models.Model):
    """Links live sessions to a course without altering the Event model."""

    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name='course_events')
    event = models.ForeignKey('events.Event', on_delete=models.CASCADE, related_name='course_links')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['course', 'event'], name='course_event_once'),
        ]
        ordering = ['event__date_start', 'created_at']

    def __str__(self):
        return f'{self.course.code} ↔ {self.event_id}'


class CoursePurchase(models.Model):
    """A user's purchase of a course. price_amount is the price copied at checkout."""

    PAYMENT_STATUS_CHOICES = (
        ('PENDING', 'Pending'),
        ('PAID', 'Paid'),
        ('REFUNDED', 'Refunded'),
    )

    user = models.ForeignKey(
        'auth.User',
        on_delete=models.CASCADE,
        related_name='course_purchases',
        null=True,
        blank=True,
        help_text='Empty when the buyer paid from the public checkout without an account.',
    )
    course = models.ForeignKey(
        Course,
        on_delete=models.PROTECT,
        related_name='purchases',
    )
    price_amount = models.FloatField(help_text='USD price copied from the course when checkout opened.')
    receipt_email = models.EmailField(
        blank=True,
        default='',
        help_text='Email confirmed at checkout for receipt and course access notices.',
    )
    checkout_token = models.CharField(
        max_length=64,
        blank=True,
        default='',
        help_text='Secret that lets a buyer without an account continue this checkout.',
    )
    payment_status = models.CharField(
        max_length=20,
        choices=PAYMENT_STATUS_CHOICES,
        default='PENDING',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['user', 'course'],
                name='course_purchase_one_per_user',
            ),
            models.UniqueConstraint(
                fields=['course', 'receipt_email'],
                condition=Q(user__isnull=True) & ~Q(receipt_email=''),
                name='course_purchase_one_guest_email',
            ),
        ]
        ordering = ['-created_at']

    def __str__(self):
        who = self.user_id or self.receipt_email or 'guest'
        return f'{who} → {self.course_id} ({self.payment_status})'

    @property
    def is_paid(self):
        return self.payment_status == 'PAID'


class BchDirectPayment(models.Model):
    """
    Self-custody BCH payment for anchors, paths, topics, token packages, courses, or events.

    Unique amount (sats) on a single receive address; verify accepts payments
    within ``BCH_AMOUNT_TOLERANCE_USD`` of ``expected_amount_sats`` at the
    order's frozen ``usd_bch_rate``. User-triggered verification (no IPN).
    """

    STATUS_PENDING = 'pending'
    STATUS_PAID = 'paid'
    STATUS_EXPIRED = 'expired'
    STATUS_CANCELLED = 'cancelled'
    STATUS_CHOICES = (
        (STATUS_PENDING, 'Pending'),
        (STATUS_PAID, 'Paid'),
        (STATUS_EXPIRED, 'Expired'),
        (STATUS_CANCELLED, 'Cancelled'),
    )

    anchor_request = models.ForeignKey(
        'content.TranscriptAnchorRequest',
        on_delete=models.CASCADE,
        related_name='bch_direct_payments',
        null=True,
        blank=True,
    )
    path_purchase = models.ForeignKey(
        'knowledge_paths.KnowledgePathPurchase',
        on_delete=models.CASCADE,
        related_name='bch_direct_payments',
        null=True,
        blank=True,
    )
    topic_purchase = models.ForeignKey(
        'content.TopicPurchase',
        on_delete=models.CASCADE,
        related_name='bch_direct_payments',
        null=True,
        blank=True,
    )
    token_purchase = models.ForeignKey(
        'payments.TokenPurchase',
        on_delete=models.CASCADE,
        related_name='bch_direct_payments',
        null=True,
        blank=True,
    )
    course_purchase = models.ForeignKey(
        'payments.CoursePurchase',
        on_delete=models.CASCADE,
        related_name='bch_direct_payments',
        null=True,
        blank=True,
    )
    transcript_generation = models.ForeignKey(
        'content.TranscriptGenerationRequest',
        on_delete=models.CASCADE,
        related_name='bch_direct_payments',
        null=True,
        blank=True,
    )
    event_registration = models.ForeignKey(
        'events.EventRegistration',
        on_delete=models.CASCADE,
        related_name='bch_direct_payments',
        null=True,
        blank=True,
    )
    address = models.CharField(max_length=128)
    expected_amount_sats = models.BigIntegerField(
        help_text='Target amount in satoshis; verify allows BCH_AMOUNT_TOLERANCE_USD variance.',
    )
    usd_amount = models.DecimalField(max_digits=12, decimal_places=2)
    usd_bch_rate = models.DecimalField(
        max_digits=18,
        decimal_places=6,
        help_text='USD per 1 BCH at order creation.',
    )
    status = models.CharField(
        max_length=16,
        choices=STATUS_CHOICES,
        default=STATUS_PENDING,
        db_index=True,
    )
    expires_at = models.DateTimeField()
    paid_at = models.DateTimeField(null=True, blank=True)
    payment_txid = models.CharField(max_length=64, blank=True, null=True, unique=True)
    provider_payload = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status', 'expires_at'], name='bch_direct_status_exp_idx'),
            models.Index(fields=['expected_amount_sats'], name='bch_direct_sats_idx'),
        ]
        constraints = [
            models.CheckConstraint(
                check=(
                    Q(
                        anchor_request__isnull=False,
                        path_purchase__isnull=True,
                        topic_purchase__isnull=True,
                        token_purchase__isnull=True,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=True,
                        event_registration__isnull=True,
                    )
                    | Q(
                        anchor_request__isnull=True,
                        path_purchase__isnull=False,
                        topic_purchase__isnull=True,
                        token_purchase__isnull=True,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=True,
                        event_registration__isnull=True,
                    )
                    | Q(
                        anchor_request__isnull=True,
                        path_purchase__isnull=True,
                        topic_purchase__isnull=False,
                        token_purchase__isnull=True,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=True,
                        event_registration__isnull=True,
                    )
                    | Q(
                        anchor_request__isnull=True,
                        path_purchase__isnull=True,
                        topic_purchase__isnull=True,
                        token_purchase__isnull=False,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=True,
                        event_registration__isnull=True,
                    )
                    | Q(
                        anchor_request__isnull=True,
                        path_purchase__isnull=True,
                        topic_purchase__isnull=True,
                        token_purchase__isnull=True,
                        course_purchase__isnull=False,
                        transcript_generation__isnull=True,
                        event_registration__isnull=True,
                    )
                    | Q(
                        anchor_request__isnull=True,
                        path_purchase__isnull=True,
                        topic_purchase__isnull=True,
                        token_purchase__isnull=True,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=False,
                        event_registration__isnull=True,
                    )
                    | Q(
                        anchor_request__isnull=True,
                        path_purchase__isnull=True,
                        topic_purchase__isnull=True,
                        token_purchase__isnull=True,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=True,
                        event_registration__isnull=False,
                    )
                ),
                name='bchdirectpayment_exactly_one_target',
            ),
        ]

    def __str__(self):
        return f'BCH {self.expected_amount_sats} sats → req {self.anchor_request_id} [{self.status}]'

    @property
    def is_expired(self):
        if self.status != self.STATUS_PENDING:
            return self.status == self.STATUS_EXPIRED
        return timezone.now() >= self.expires_at

    @property
    def expected_amount_bch(self):
        from decimal import Decimal

        return Decimal(self.expected_amount_sats or 0) / Decimal(100_000_000)

    @property
    def buyer(self):
        if self.path_purchase_id:
            return self.path_purchase.user
        if self.topic_purchase_id:
            return self.topic_purchase.user
        if self.anchor_request_id:
            return self.anchor_request.requester
        if self.token_purchase_id:
            return self.token_purchase.user
        if self.course_purchase_id:
            return self.course_purchase.user
        if self.transcript_generation_id:
            return self.transcript_generation.requester
        if self.event_registration_id:
            return self.event_registration.user
        return None

    def mark_expired_if_needed(self):
        if self.status == self.STATUS_PENDING and timezone.now() >= self.expires_at:
            self.status = self.STATUS_EXPIRED
            self.save(update_fields=['status', 'updated_at'])
        return self


class PayphonePayment(models.Model):
    """Payphone Botón de pago order linked to exactly one entitlement."""

    STATUS_PENDING = 'pending'
    STATUS_APPROVED = 'approved'
    STATUS_CANCELED = 'canceled'
    STATUS_FAILED = 'failed'
    STATUS_EXPIRED = 'expired'
    STATUS_CHOICES = (
        (STATUS_PENDING, 'Pending'),
        (STATUS_APPROVED, 'Approved'),
        (STATUS_CANCELED, 'Canceled'),
        (STATUS_FAILED, 'Failed'),
        (STATUS_EXPIRED, 'Expired'),
    )

    event_registration = models.ForeignKey(
        'events.EventRegistration',
        on_delete=models.CASCADE,
        related_name='payphone_payments',
        null=True,
        blank=True,
    )
    path_purchase = models.ForeignKey(
        'knowledge_paths.KnowledgePathPurchase',
        on_delete=models.CASCADE,
        related_name='payphone_payments',
        null=True,
        blank=True,
    )
    topic_purchase = models.ForeignKey(
        'content.TopicPurchase',
        on_delete=models.CASCADE,
        related_name='payphone_payments',
        null=True,
        blank=True,
    )
    anchor_request = models.ForeignKey(
        'content.TranscriptAnchorRequest',
        on_delete=models.CASCADE,
        related_name='payphone_payments',
        null=True,
        blank=True,
    )
    token_purchase = models.ForeignKey(
        'payments.TokenPurchase',
        on_delete=models.CASCADE,
        related_name='payphone_payments',
        null=True,
        blank=True,
    )
    course_purchase = models.ForeignKey(
        'payments.CoursePurchase',
        on_delete=models.CASCADE,
        related_name='payphone_payments',
        null=True,
        blank=True,
    )
    transcript_generation = models.ForeignKey(
        'content.TranscriptGenerationRequest',
        on_delete=models.CASCADE,
        related_name='payphone_payments',
        null=True,
        blank=True,
    )
    client_transaction_id = models.CharField(max_length=64, unique=True)
    payphone_payment_id = models.CharField(max_length=64, blank=True, default='', db_index=True)
    transaction_id = models.BigIntegerField(null=True, blank=True, db_index=True)
    amount_cents = models.PositiveIntegerField(help_text='Total charged in USD cents.')
    currency = models.CharField(max_length=8, default='USD')
    reference = models.CharField(max_length=256, blank=True, default='')
    status = models.CharField(
        max_length=16,
        choices=STATUS_CHOICES,
        default=STATUS_PENDING,
        db_index=True,
    )
    pay_with_card_url = models.URLField(max_length=512, blank=True, default='')
    pay_with_payphone_url = models.URLField(max_length=512, blank=True, default='')
    expires_at = models.DateTimeField()
    paid_at = models.DateTimeField(null=True, blank=True)
    provider_payload = models.JSONField(default=dict, blank=True)
    confirm_payload = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status', 'expires_at'], name='payphone_status_exp_idx'),
        ]
        constraints = [
            models.CheckConstraint(
                check=(
                    Q(
                        event_registration__isnull=False,
                        path_purchase__isnull=True,
                        topic_purchase__isnull=True,
                        anchor_request__isnull=True,
                        token_purchase__isnull=True,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=True,
                    )
                    | Q(
                        event_registration__isnull=True,
                        path_purchase__isnull=False,
                        topic_purchase__isnull=True,
                        anchor_request__isnull=True,
                        token_purchase__isnull=True,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=True,
                    )
                    | Q(
                        event_registration__isnull=True,
                        path_purchase__isnull=True,
                        topic_purchase__isnull=False,
                        anchor_request__isnull=True,
                        token_purchase__isnull=True,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=True,
                    )
                    | Q(
                        event_registration__isnull=True,
                        path_purchase__isnull=True,
                        topic_purchase__isnull=True,
                        anchor_request__isnull=False,
                        token_purchase__isnull=True,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=True,
                    )
                    | Q(
                        event_registration__isnull=True,
                        path_purchase__isnull=True,
                        topic_purchase__isnull=True,
                        anchor_request__isnull=True,
                        token_purchase__isnull=False,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=True,
                    )
                    | Q(
                        event_registration__isnull=True,
                        path_purchase__isnull=True,
                        topic_purchase__isnull=True,
                        anchor_request__isnull=True,
                        token_purchase__isnull=True,
                        course_purchase__isnull=False,
                        transcript_generation__isnull=True,
                    )
                    | Q(
                        event_registration__isnull=True,
                        path_purchase__isnull=True,
                        topic_purchase__isnull=True,
                        anchor_request__isnull=True,
                        token_purchase__isnull=True,
                        course_purchase__isnull=True,
                        transcript_generation__isnull=False,
                    )
                ),
                name='payphonepayment_exactly_one_target',
            ),
        ]

    def __str__(self):
        return f'Payphone {self.client_transaction_id} [{self.status}]'

    @property
    def is_paid(self):
        return self.status == self.STATUS_APPROVED

    @property
    def is_expired(self):
        if self.status != self.STATUS_PENDING:
            return self.status == self.STATUS_EXPIRED
        return timezone.now() >= self.expires_at

    @property
    def amount_usd(self):
        return (Decimal(self.amount_cents or 0) / Decimal(100)).quantize(Decimal('0.01'))

    @property
    def buyer(self):
        if self.event_registration_id:
            return self.event_registration.user
        if self.path_purchase_id:
            return self.path_purchase.user
        if self.topic_purchase_id:
            return self.topic_purchase.user
        if self.anchor_request_id:
            return self.anchor_request.requester
        if self.token_purchase_id:
            return self.token_purchase.user
        if self.course_purchase_id:
            return self.course_purchase.user
        if self.transcript_generation_id:
            return self.transcript_generation.requester
        return None

    def mark_expired_if_needed(self):
        if self.status == self.STATUS_PENDING and timezone.now() >= self.expires_at:
            self.status = self.STATUS_EXPIRED
            self.save(update_fields=['status', 'updated_at'])
        return self


class TokenPackage(models.Model):
    """Staff-editable SKU of platform tokens sold for USD (paid in BCH / NOWPayments)."""

    name = models.CharField(max_length=80)
    token_amount = models.PositiveIntegerField(help_text='Paid tokens (face value).')
    bonus_tokens = models.PositiveIntegerField(
        default=0,
        help_text='Extra tokens credited on purchase (reward). Not charged.',
    )
    usd_price = models.DecimalField(max_digits=12, decimal_places=2)
    is_active = models.BooleanField(default=True, db_index=True)
    sort_order = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['sort_order', 'token_amount', 'id']

    def __str__(self):
        bonus = f' +{self.bonus_tokens} bonus' if self.bonus_tokens else ''
        return f'{self.name} ({self.token_amount}{bonus} tokens / ${self.usd_price})'

    @property
    def total_tokens(self) -> int:
        return int(self.token_amount or 0) + int(self.bonus_tokens or 0)

    @staticmethod
    def unit_usd_price() -> Decimal:
        from django.conf import settings
        return Decimal(str(settings.PLATFORM_TOKEN_USD_PRICE)).quantize(Decimal('0.01'))

    @classmethod
    def usd_price_for_amount(cls, token_amount: int) -> Decimal:
        return (Decimal(int(token_amount)) * cls.unit_usd_price()).quantize(Decimal('0.01'))

    def clean(self):
        from django.core.exceptions import ValidationError

        super().clean()
        if self.token_amount and self.usd_price is not None:
            expected = self.usd_price_for_amount(self.token_amount)
            actual = Decimal(self.usd_price).quantize(Decimal('0.01'))
            if actual != expected:
                unit = self.unit_usd_price()
                raise ValidationError({
                    'usd_price': (
                        f'Debe ser ${expected} ({self.token_amount} tokens × ${unit}/token). '
                        'Los tokens de recompensa no se cobran.'
                    ),
                })


class TokenPurchase(models.Model):
    """A user's attempt to buy a token package. Repeatable (same package many times)."""

    STATUS_PENDING = 'PENDING'
    STATUS_PAID = 'PAID'
    STATUS_CANCELLED = 'CANCELLED'
    STATUS_REFUNDED = 'REFUNDED'
    PAYMENT_STATUS_CHOICES = (
        (STATUS_PENDING, 'Pending'),
        (STATUS_PAID, 'Paid'),
        (STATUS_CANCELLED, 'Cancelled'),
        (STATUS_REFUNDED, 'Refunded'),
    )

    user = models.ForeignKey(
        'auth.User',
        on_delete=models.CASCADE,
        related_name='token_purchases',
    )
    package = models.ForeignKey(
        TokenPackage,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='purchases',
    )
    package_name = models.CharField(max_length=80, blank=True, default='')
    token_amount = models.PositiveIntegerField(help_text='Paid tokens snapshot.')
    bonus_tokens = models.PositiveIntegerField(
        default=0,
        help_text='Bonus tokens snapshot credited with the purchase.',
    )
    usd_price = models.DecimalField(max_digits=12, decimal_places=2)
    payment_status = models.CharField(
        max_length=20,
        choices=PAYMENT_STATUS_CHOICES,
        default=STATUS_PENDING,
        db_index=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.user_id} → {self.total_tokens} tokens ({self.payment_status})'

    @property
    def total_tokens(self) -> int:
        return int(self.token_amount or 0) + int(self.bonus_tokens or 0)

    @property
    def is_paid(self):
        return self.payment_status == self.STATUS_PAID


class TokenLedgerEntry(models.Model):
    """Append-only platform token movements. Purchase credits / anchor spends are unique."""

    REASON_PURCHASE = 'purchase'
    REASON_ADJUSTMENT = 'adjustment'
    REASON_SPEND = 'spend'
    REASON_CHOICES = (
        (REASON_PURCHASE, 'Purchase'),
        (REASON_ADJUSTMENT, 'Adjustment'),
        (REASON_SPEND, 'Spend'),
    )

    user = models.ForeignKey(
        'auth.User',
        on_delete=models.CASCADE,
        related_name='token_ledger_entries',
    )
    delta = models.IntegerField(help_text='Signed token amount. Credits are positive.')
    reason = models.CharField(max_length=20, choices=REASON_CHOICES, db_index=True)
    token_purchase = models.ForeignKey(
        TokenPurchase,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='ledger_entries',
    )
    anchor_request = models.ForeignKey(
        'content.TranscriptAnchorRequest',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='token_ledger_entries',
        help_text='Set when reason=spend for a paid Bitcoin anchor request.',
    )
    transcript_generation = models.ForeignKey(
        'content.TranscriptGenerationRequest',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='token_ledger_entries',
        help_text='Set when reason=spend for a paid transcript generation request.',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['token_purchase'],
                condition=Q(reason='purchase') & Q(token_purchase__isnull=False),
                name='unique_token_purchase_ledger_credit',
            ),
            models.UniqueConstraint(
                fields=['anchor_request'],
                condition=Q(reason='spend') & Q(anchor_request__isnull=False),
                name='unique_token_anchor_request_spend',
            ),
            models.UniqueConstraint(
                fields=['transcript_generation'],
                condition=Q(reason='spend') & Q(transcript_generation__isnull=False),
                name='unique_token_transcript_generation_spend',
            ),
        ]

    def __str__(self):
        sign = '+' if self.delta >= 0 else ''
        return f'{self.user_id} {sign}{self.delta} ({self.reason})'
