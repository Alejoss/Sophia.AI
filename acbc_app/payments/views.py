import json
import logging

from django.conf import settings
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator
from rest_framework import status
from rest_framework.permissions import IsAuthenticated, AllowAny, IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from content.models import Topic, TopicPurchase, TranscriptAnchorRequest
from events.models import EventRegistration
from knowledge_paths.models import KnowledgePath, KnowledgePathPurchase
from payments.bch_client import get_bch_network, is_bch_direct_configured
from payments.bch_services import (
    BchPaymentError,
    create_or_reuse_bch_payment,
    list_staff_bch_orders,
    manual_confirm_bch_payment,
    report_bch_payment_txid,
    verify_bch_payment,
)
from payments.models import BchDirectPayment, Course, CoursePurchase, CryptoPayment, TokenPackage, TokenPurchase
from payments.nowpayments_client import NOWPaymentsClient, NOWPaymentsError
from payments.payphone_client import PayphoneError
from payments.payphone_services import (
    confirm_payphone_return,
    create_or_reuse_payphone_payment,
    is_payphone_configured,
    resolve_payphone_target,
)
from payments.serializers import (
    AdminBchOrderSerializer,
    BchDirectPaymentSerializer,
    CryptoPaymentSerializer,
    PayphonePaymentSerializer,
    TokenPackageSerializer,
    TokenPurchaseSerializer,
)
from payments.services import (
    ALLOWED_PAY_CURRENCIES,
    OPEN_PAYMENT_STATUSES,
    cancel_token_purchase,
    create_anchor_request_payment,
    create_course_purchase_payment,
    create_event_registration_payment,
    create_path_purchase_payment,
    course_purchase_buyer_ok,
    get_or_create_course_purchase,
    create_token_purchase,
    create_token_purchase_payment,
    pay_anchor_request_with_tokens,
    refresh_crypto_payment_from_nowpayments,
    sync_payment_from_provider,
)
from payments.token_ledger import InsufficientTokenBalance
from payments.token_pricing import tokens_required_for_usd
from content.serializers import TranscriptAnchorRequestSerializer

logger = logging.getLogger(__name__)


def _ctx_bits(**ctx):
    return ' '.join(f'{key}={value}' for key, value in ctx.items() if value is not None)


def _bch_error_response(exc, *, action, **ctx):
    """
    Log BCH business/infra failures at the HTTP boundary.

    Infrastructure errors are also logged in bch_services; this adds the
    endpoint + entitlement ids that operators grep for in access logs.
    Extra ``exc.details`` (e.g. verify mismatch diagnostics) are appended so a
    single WARNING line is enough when a buyer reports a failed verify.
    """
    details = getattr(exc, 'details', None) or {}
    extra = {**ctx, **details}
    logger.warning('BCH %s failed %s: %s', action, _ctx_bits(**extra), exc)
    return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)


def _request_bch_txid(request) -> str:
    """TXID from verify body (required for buyer-triggered chain lookup)."""
    return (request.data.get('txid') or request.data.get('payment_txid') or '').strip()


def _permission_error_response(exc, *, action, **ctx):
    logger.info('Payment %s forbidden %s: %s', action, _ctx_bits(**ctx), exc)
    return Response({'error': str(exc)}, status=status.HTTP_403_FORBIDDEN)


def _validation_error_response(exc, *, action, **ctx):
    logger.info('Payment %s rejected %s: %s', action, _ctx_bits(**ctx), exc)
    return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)


def _nowpayments_error_response(exc, *, action, **ctx):
    logger.warning('NOWPayments %s failed %s: %s', action, _ctx_bits(**ctx), exc)
    return Response({'error': str(exc)}, status=status.HTTP_502_BAD_GATEWAY)


def _payphone_error_response(exc, *, action, **ctx):
    logger.warning('Payphone %s failed %s: %s', action, _ctx_bits(**ctx), exc)
    status_code = getattr(exc, 'status_code', None)
    http_status = status.HTTP_502_BAD_GATEWAY
    if status_code and 400 <= int(status_code) < 500:
        http_status = status.HTTP_400_BAD_REQUEST
    return Response({'error': str(exc)}, status=http_status)


def _unexpected_payment_error_response(exc, *, action, public_message, **ctx):
    logger.error(
        'Unexpected error during payment %s %s: %s',
        action,
        _ctx_bits(**ctx),
        exc,
        exc_info=True,
    )
    return Response({'error': public_message}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


def _find_crypto_payment_for_ipn(body: dict):
    """Resolve CryptoPayment from NOWPayments IPN payload (payment or invoice flow)."""
    order_id = body.get('order_id')
    if order_id:
        try:
            return CryptoPayment.objects.select_related(
                'event_registration',
                'path_purchase',
                'anchor_request',
                'token_purchase',
            ).get(order_id=order_id)
        except CryptoPayment.DoesNotExist:
            pass

    invoice_id = body.get('invoice_id')
    if invoice_id is not None:
        payment = CryptoPayment.objects.filter(nowpayments_payment_id=invoice_id).first()
        if payment:
            return payment
        payment = CryptoPayment.objects.filter(provider_payload__invoice_id=invoice_id).first()
        if payment:
            return payment
        payment = CryptoPayment.objects.filter(provider_payload__id=invoice_id).first()
        if payment:
            return payment

    payment_id = body.get('payment_id')
    if payment_id is not None:
        payment = CryptoPayment.objects.filter(nowpayments_payment_id=payment_id).first()
        if payment:
            return payment
        payment = CryptoPayment.objects.filter(provider_payload__payment_id=payment_id).first()
        if payment:
            return payment

    return None


def _checkout_token(request) -> str:
    return (request.headers.get('X-Course-Checkout-Token') or '').strip()


def _actor_id(request):
    user = getattr(request, 'user', None)
    if user is not None and getattr(user, 'is_authenticated', False):
        return user.id
    return None


def _user_can_access_payment(user, payment: CryptoPayment, checkout_token='') -> bool:
    authenticated = getattr(user, 'is_authenticated', False)
    if payment.course_purchase_id:
        purchase = payment.course_purchase
        if purchase.user_id is None:
            return course_purchase_buyer_ok(purchase, user, checkout_token)
        if not authenticated:
            return False
        return user.id == purchase.user_id or user.is_staff
    if not authenticated:
        return False
    if payment.event_registration_id:
        reg = payment.event_registration
        return user.id in (reg.user_id, reg.event.owner_id)
    if payment.path_purchase_id:
        purchase = payment.path_purchase
        return user.id in (purchase.user_id, purchase.knowledge_path.author_id)
    if payment.anchor_request_id:
        return user.id == payment.anchor_request.requester_id or user.is_staff
    if payment.token_purchase_id:
        return user.id == payment.token_purchase.user_id or user.is_staff
    return False


class PaymentGatewayStatusView(APIView):
    """Public info about whether crypto payments are enabled."""

    permission_classes = [AllowAny]

    def get(self, request):
        client = NOWPaymentsClient()
        price_usd = float(getattr(settings, 'ANCHOR_REQUEST_PRICE_USD', 1))
        return Response({
            'enabled': client.configured,
            'currencies': sorted(ALLOWED_PAY_CURRENCIES),
            'provider': 'nowpayments',
            'bch_direct_enabled': is_bch_direct_configured(),
            'bch_network': get_bch_network(),
            'methods': {
                'nowpayments': client.configured,
                'bch_direct': is_bch_direct_configured(),
                'payphone': is_payphone_configured(),
                'platform_tokens': True,
            },
            'payphone_enabled': is_payphone_configured(),
            'anchor_price_usd': price_usd,
            'anchor_price_tokens': tokens_required_for_usd(price_usd),
        })


class EventRegistrationPaymentView(APIView):
    """Create or refresh a NOWPayments invoice for an event registration."""

    permission_classes = [IsAuthenticated]

    def post(self, request, registration_id):
        pay_currency = (request.data.get('pay_currency') or '').lower().strip() or None

        try:
            registration = EventRegistration.objects.select_related('event', 'user').get(pk=registration_id)
        except EventRegistration.DoesNotExist:
            return Response({'error': 'Registro no encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        logger.info(
            'Payment create request event_registration=%s user=%s event=%s',
            registration_id,
            request.user.id,
            registration.event_id,
        )

        try:
            payment = create_event_registration_payment(
                event_registration=registration,
                pay_currency=pay_currency,
                user=request.user,
            )
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='create_event_payment', registration_id=registration_id, user_id=request.user.id,
            )
        except ValueError as exc:
            return _validation_error_response(
                exc, action='create_event_payment', registration_id=registration_id, user_id=request.user.id,
            )
        except NOWPaymentsError as exc:
            return _nowpayments_error_response(
                exc, action='create_event_payment', registration_id=registration_id, user_id=request.user.id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='create_event_payment',
                public_message='No se pudo iniciar el pago. Inténtalo de nuevo.',
                registration_id=registration_id,
                user_id=request.user.id,
            )

        logger.info(
            'Payment created id=%s order=%s event_registration=%s',
            payment.id,
            payment.order_id,
            registration_id,
        )
        return Response(CryptoPaymentSerializer(payment).data, status=status.HTTP_201_CREATED)


def _viewer_is_subscribed(course: Course, user) -> bool:
    """A paid purchase or a live registration counts as subscribed."""
    if not getattr(user, 'is_authenticated', False):
        return False
    if CoursePurchase.objects.filter(
        course=course,
        user=user,
        payment_status='PAID',
    ).exists():
        return True
    return EventRegistration.objects.filter(
        user=user,
        registration_status='REGISTERED',
        event__deleted=False,
        event__course_links__course=course,
    ).exists()


def _course_payload(course: Course, user=None) -> dict:
    path = course.knowledge_path
    events = []
    for link in course.course_events.all():
        event = link.event
        if event.deleted or not event.is_visible:
            continue
        events.append({
            'id': event.id,
            'title': event.title,
            'date_start': event.date_start,
            'date_end': event.date_end,
            'date_start_has_time': event.date_start_has_time,
            'date_end_has_time': event.date_end_has_time,
        })
    return {
        'code': course.code,
        'title': course.title,
        'price_usd': course.price_usd,
        'sales_enabled': course.sales_enabled,
        'is_for_sale': course.is_for_sale,
        'public_landing': course.public_landing,
        'landing_path': course.landing_path,
        'knowledge_path_id': path.id if path else None,
        'knowledge_path_title': path.title if path else None,
        'viewer_is_subscribed': _viewer_is_subscribed(course, user),
        'events': events,
        'status': course.status,
        'starts_at': course.starts_at,
        'ends_at': course.ends_at,
        'has_started': course.has_started(),
        'aula_path': course.aula_path,
        'can_enter_aula': course.user_can_open_aula(user),
    }


def _public_course_choice(course: Course) -> dict:
    return {
        'code': course.code,
        'title': course.title,
        'path': course.landing_path,
    }


def _course_purchase_payload(purchase: CoursePurchase) -> dict:
    payload = {
        'id': purchase.id,
        'course_code': purchase.course.code,
        'title': purchase.course.title,
        'price_amount': purchase.price_amount,
        'receipt_email': purchase.receipt_email or '',
        'payment_status': purchase.payment_status,
        'is_paid': purchase.is_paid,
    }
    if purchase.user_id is None and purchase.checkout_token:
        payload['checkout_token'] = purchase.checkout_token
    return payload


class PublicCourseListView(APIView):
    """Courses whose page an event creator can attach a live event to."""

    permission_classes = [AllowAny]

    def get(self, request):
        courses = Course.objects.filter(public_landing=True).order_by('title')
        return Response([_public_course_choice(course) for course in courses])


class CourseDetailView(APIView):
    """Public course price. The landing and checkout read this row."""

    permission_classes = [AllowAny]

    def get(self, request, course_code):
        try:
            course = (
                Course.objects
                .select_related('knowledge_path')
                .prefetch_related('course_events__event')
                .get(code=course_code)
            )
        except Course.DoesNotExist:
            return Response({'error': 'Curso no encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        return Response(_course_payload(course, request.user))


class CoursePurchaseView(APIView):
    """Create or fetch a course purchase.

    Signed-in buyers are stored on their account. Everyone else checks out
    with the receipt email alone; the response includes a checkout token.
    """

    permission_classes = [AllowAny]

    def post(self, request):
        course_code = (request.data.get('course_code') or '').strip()
        receipt_email = request.data.get('receipt_email')
        buyer = request.user if request.user.is_authenticated else None
        try:
            purchase = get_or_create_course_purchase(
                course_code=course_code,
                user=buyer,
                receipt_email=receipt_email,
            )
        except ValueError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(_course_purchase_payload(purchase), status=status.HTTP_200_OK)


class CoursePurchasePaymentView(APIView):
    """Create or refresh a NOWPayments invoice for a course purchase."""

    permission_classes = [AllowAny]

    def post(self, request, purchase_id):
        pay_currency = (request.data.get('pay_currency') or '').lower().strip() or None
        actor_id = _actor_id(request)
        try:
            purchase = CoursePurchase.objects.select_related('user', 'course').get(pk=purchase_id)
        except CoursePurchase.DoesNotExist:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        try:
            payment = create_course_purchase_payment(
                course_purchase=purchase,
                pay_currency=pay_currency,
                user=request.user,
                checkout_token=_checkout_token(request),
            )
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='create_course_payment', purchase_id=purchase_id, user_id=actor_id,
            )
        except ValueError as exc:
            return _validation_error_response(
                exc, action='create_course_payment', purchase_id=purchase_id, user_id=actor_id,
            )
        except NOWPaymentsError as exc:
            return _nowpayments_error_response(
                exc, action='create_course_payment', purchase_id=purchase_id, user_id=actor_id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='create_course_payment',
                public_message='No se pudo iniciar el pago. Inténtalo de nuevo.',
                purchase_id=purchase_id,
                user_id=actor_id,
            )
        return Response(CryptoPaymentSerializer(payment).data, status=status.HTTP_201_CREATED)


class CoursePurchasePaymentsListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, purchase_id):
        try:
            purchase = CoursePurchase.objects.get(pk=purchase_id)
        except CoursePurchase.DoesNotExist:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        if not course_purchase_buyer_ok(
            purchase, request.user, _checkout_token(request), allow_staff=True,
        ):
            return Response({'error': 'Permiso denegado.'}, status=status.HTTP_403_FORBIDDEN)

        payments = CryptoPayment.objects.filter(course_purchase=purchase).order_by('-created_at')[:10]
        client = NOWPaymentsClient()
        if client.configured:
            refreshed = []
            for payment in payments:
                if payment.payment_status in OPEN_PAYMENT_STATUSES:
                    try:
                        payment = refresh_crypto_payment_from_nowpayments(payment)
                    except NOWPaymentsError as exc:
                        logger.warning(
                            'Could not refresh payment %s for course_purchase %s: %s',
                            payment.id,
                            purchase_id,
                            exc,
                        )
                refreshed.append(payment)
            payments = refreshed
        return Response(CryptoPaymentSerializer(payments, many=True).data)


def _get_course_purchase(purchase_id):
    try:
        return CoursePurchase.objects.select_related('user', 'course').get(pk=purchase_id)
    except CoursePurchase.DoesNotExist:
        return None


class CoursePurchaseBchPaymentView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, purchase_id):
        purchase = _get_course_purchase(purchase_id)
        if purchase is None:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        if not course_purchase_buyer_ok(
            purchase, request.user, _checkout_token(request), allow_staff=True,
        ):
            return Response({'error': 'Permiso denegado.'}, status=status.HTTP_403_FORBIDDEN)
        payment = _latest_bch_for(course_purchase=purchase)
        return Response({
            'payment': BchDirectPaymentSerializer(payment).data if payment else None,
            'bch_direct_enabled': is_bch_direct_configured(),
            'bch_network': get_bch_network(),
        })

    def post(self, request, purchase_id):
        purchase = _get_course_purchase(purchase_id)
        if purchase is None:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        actor_id = _actor_id(request)
        try:
            payment = create_or_reuse_bch_payment(
                user=request.user,
                course_purchase=purchase,
                checkout_token=_checkout_token(request),
            )
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='create_course_bch', purchase_id=purchase_id, user_id=actor_id,
            )
        except BchPaymentError as exc:
            return _bch_error_response(
                exc, action='create_course_bch', purchase_id=purchase_id, user_id=actor_id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='create_course_bch',
                public_message='No se pudo crear la orden BCH. Inténtalo de nuevo.',
                purchase_id=purchase_id,
                user_id=actor_id,
            )
        return Response(BchDirectPaymentSerializer(payment).data, status=status.HTTP_201_CREATED)


class CoursePurchaseBchVerifyView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, purchase_id):
        purchase = _get_course_purchase(purchase_id)
        if purchase is None:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        actor_id = _actor_id(request)
        try:
            payment = verify_bch_payment(
                user=request.user,
                course_purchase=purchase,
                payment_txid=_request_bch_txid(request),
                checkout_token=_checkout_token(request),
            )
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='verify_course_bch', purchase_id=purchase_id, user_id=actor_id,
            )
        except BchPaymentError as exc:
            return _bch_error_response(
                exc, action='verify_course_bch', purchase_id=purchase_id, user_id=actor_id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='verify_course_bch',
                public_message='No se pudo verificar el pago BCH. Inténtalo de nuevo.',
                purchase_id=purchase_id,
                user_id=actor_id,
            )
        purchase.refresh_from_db()
        return Response({
            'payment': BchDirectPaymentSerializer(payment).data,
            'purchase': {
                'id': purchase.id,
                'payment_status': purchase.payment_status,
                'is_paid': purchase.is_paid,
                'course_code': purchase.course.code,
                'title': purchase.course.title,
            },
        })


class PathPurchasePaymentView(APIView):
    """Create or refresh a NOWPayments invoice for a knowledge path purchase."""

    permission_classes = [IsAuthenticated]

    def post(self, request, purchase_id):
        pay_currency = (request.data.get('pay_currency') or '').lower().strip() or None

        try:
            purchase = KnowledgePathPurchase.objects.select_related(
                'knowledge_path', 'user'
            ).get(pk=purchase_id)
        except KnowledgePathPurchase.DoesNotExist:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)

        try:
            payment = create_path_purchase_payment(
                path_purchase=purchase,
                pay_currency=pay_currency,
                user=request.user,
            )
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='create_path_payment', purchase_id=purchase_id, user_id=request.user.id,
            )
        except ValueError as exc:
            return _validation_error_response(
                exc, action='create_path_payment', purchase_id=purchase_id, user_id=request.user.id,
            )
        except NOWPaymentsError as exc:
            return _nowpayments_error_response(
                exc, action='create_path_payment', purchase_id=purchase_id, user_id=request.user.id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='create_path_payment',
                public_message='No se pudo iniciar el pago. Inténtalo de nuevo.',
                purchase_id=purchase_id,
                user_id=request.user.id,
            )

        return Response(CryptoPaymentSerializer(payment).data, status=status.HTTP_201_CREATED)


class CryptoPaymentDetailView(APIView):
    """Poll payment status (syncs with NOWPayments)."""

    permission_classes = [AllowAny]

    def get(self, request, payment_id):
        try:
            payment = CryptoPayment.objects.select_related(
                'event_registration',
                'event_registration__user',
                'event_registration__event',
                'path_purchase',
                'path_purchase__user',
                'path_purchase__knowledge_path',
                'anchor_request',
                'anchor_request__requester',
                'token_purchase',
                'token_purchase__user',
                'course_purchase',
                'course_purchase__user',
            ).get(pk=payment_id)
        except CryptoPayment.DoesNotExist:
            return Response({'error': 'Pago no encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        if not _user_can_access_payment(request.user, payment, _checkout_token(request)):
            return Response({'error': 'Permiso denegado.'}, status=status.HTTP_403_FORBIDDEN)

        client = NOWPaymentsClient()
        if client.configured:
            try:
                payment = refresh_crypto_payment_from_nowpayments(payment)
            except NOWPaymentsError as exc:
                logger.warning('Could not refresh payment %s: %s', payment_id, exc)

        return Response(CryptoPaymentSerializer(payment).data)


class RegistrationPaymentsListView(APIView):
    """List payments for a registration (participant or event owner)."""

    permission_classes = [IsAuthenticated]

    def get(self, request, registration_id):
        try:
            registration = EventRegistration.objects.select_related('event').get(pk=registration_id)
        except EventRegistration.DoesNotExist:
            return Response({'error': 'Registro no encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        if registration.user_id != request.user.id and registration.event.owner_id != request.user.id:
            return Response({'error': 'Permiso denegado.'}, status=status.HTTP_403_FORBIDDEN)

        payments = CryptoPayment.objects.filter(event_registration=registration).order_by('-created_at')[:10]
        client = NOWPaymentsClient()
        if client.configured:
            refreshed = []
            for payment in payments:
                if payment.payment_status in OPEN_PAYMENT_STATUSES:
                    try:
                        payment = refresh_crypto_payment_from_nowpayments(payment)
                    except NOWPaymentsError as exc:
                        logger.warning(
                            'Could not refresh payment %s for event_registration %s: %s',
                            payment.id,
                            registration_id,
                            exc,
                        )
                refreshed.append(payment)
            payments = refreshed
        return Response(CryptoPaymentSerializer(payments, many=True).data)


def _get_event_registration(registration_id):
    try:
        return EventRegistration.objects.select_related('event', 'user').get(pk=registration_id)
    except EventRegistration.DoesNotExist:
        return None


class EventRegistrationBchPaymentView(APIView):
    """Create or reuse a direct BCH order for an event registration."""

    permission_classes = [IsAuthenticated]

    def get(self, request, registration_id):
        registration = _get_event_registration(registration_id)
        if registration is None:
            return Response({'error': 'Registro no encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        if (
            registration.user_id != request.user.id
            and registration.event.owner_id != request.user.id
            and not request.user.is_staff
        ):
            return Response({'error': 'Permiso denegado.'}, status=status.HTTP_403_FORBIDDEN)
        payment = _latest_bch_for(event_registration=registration)
        return Response({
            'payment': BchDirectPaymentSerializer(payment).data if payment else None,
            'bch_direct_enabled': is_bch_direct_configured(),
            'bch_network': get_bch_network(),
        })

    def post(self, request, registration_id):
        registration = _get_event_registration(registration_id)
        if registration is None:
            return Response({'error': 'Registro no encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        try:
            payment = create_or_reuse_bch_payment(
                user=request.user,
                event_registration=registration,
            )
        except PermissionError as exc:
            return _permission_error_response(
                exc,
                action='create_event_bch',
                registration_id=registration_id,
                user_id=request.user.id,
            )
        except BchPaymentError as exc:
            return _bch_error_response(
                exc,
                action='create_event_bch',
                registration_id=registration_id,
                user_id=request.user.id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='create_event_bch',
                public_message='No se pudo crear la orden BCH. Inténtalo de nuevo.',
                registration_id=registration_id,
                user_id=request.user.id,
            )
        return Response(BchDirectPaymentSerializer(payment).data, status=status.HTTP_201_CREATED)


class EventRegistrationBchVerifyView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, registration_id):
        registration = _get_event_registration(registration_id)
        if registration is None:
            return Response({'error': 'Registro no encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        try:
            payment = verify_bch_payment(
                user=request.user,
                event_registration=registration,
                payment_txid=_request_bch_txid(request),
            )
        except PermissionError as exc:
            return _permission_error_response(
                exc,
                action='verify_event_bch',
                registration_id=registration_id,
                user_id=request.user.id,
            )
        except BchPaymentError as exc:
            return _bch_error_response(
                exc,
                action='verify_event_bch',
                registration_id=registration_id,
                user_id=request.user.id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='verify_event_bch',
                public_message='No se pudo verificar el pago BCH. Inténtalo de nuevo.',
                registration_id=registration_id,
                user_id=request.user.id,
            )
        registration.refresh_from_db()
        return Response({
            'payment': BchDirectPaymentSerializer(payment).data,
            'registration': {
                'id': registration.id,
                'payment_status': registration.payment_status,
                'is_paid': registration.payment_status == 'PAID',
                'event_id': registration.event_id,
            },
        })


class PathPurchasePaymentsListView(APIView):
    """List payments for a knowledge path purchase."""

    permission_classes = [IsAuthenticated]

    def get(self, request, purchase_id):
        try:
            purchase = KnowledgePathPurchase.objects.select_related('knowledge_path').get(pk=purchase_id)
        except KnowledgePathPurchase.DoesNotExist:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)

        if purchase.user_id != request.user.id and purchase.knowledge_path.author_id != request.user.id:
            return Response({'error': 'Permiso denegado.'}, status=status.HTTP_403_FORBIDDEN)

        payments = CryptoPayment.objects.filter(path_purchase=purchase).order_by('-created_at')[:10]
        client = NOWPaymentsClient()
        if client.configured:
            refreshed = []
            for payment in payments:
                if payment.payment_status in OPEN_PAYMENT_STATUSES:
                    try:
                        payment = refresh_crypto_payment_from_nowpayments(payment)
                    except NOWPaymentsError as exc:
                        logger.warning(
                            'Could not refresh payment %s for path_purchase %s: %s',
                            payment.id,
                            purchase_id,
                            exc,
                        )
                refreshed.append(payment)
            payments = refreshed
        return Response(CryptoPaymentSerializer(payments, many=True).data)


class AnchorRequestPaymentView(APIView):
    """Create or refresh a NOWPayments invoice for a transcript anchor request."""

    permission_classes = [IsAuthenticated]

    def post(self, request, request_id):
        pay_currency = (request.data.get('pay_currency') or '').lower().strip() or None
        try:
            anchor_request = TranscriptAnchorRequest.objects.select_related(
                'content', 'requester'
            ).get(pk=request_id)
        except TranscriptAnchorRequest.DoesNotExist:
            return Response({'error': 'Solicitud no encontrada.'}, status=status.HTTP_404_NOT_FOUND)

        try:
            payment = create_anchor_request_payment(
                anchor_request=anchor_request,
                pay_currency=pay_currency,
                user=request.user,
            )
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='create_anchor_payment', request_id=request_id, user_id=request.user.id,
            )
        except ValueError as exc:
            return _validation_error_response(
                exc, action='create_anchor_payment', request_id=request_id, user_id=request.user.id,
            )
        except NOWPaymentsError as exc:
            return _nowpayments_error_response(
                exc, action='create_anchor_payment', request_id=request_id, user_id=request.user.id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='create_anchor_payment',
                public_message='No se pudo iniciar el pago. Inténtalo de nuevo.',
                request_id=request_id,
                user_id=request.user.id,
            )

        return Response(CryptoPaymentSerializer(payment).data, status=status.HTTP_201_CREATED)


class AnchorRequestPaymentsListView(APIView):
    """List payments for an anchor request."""

    permission_classes = [IsAuthenticated]

    def get(self, request, request_id):
        try:
            anchor_request = TranscriptAnchorRequest.objects.get(pk=request_id)
        except TranscriptAnchorRequest.DoesNotExist:
            return Response({'error': 'Solicitud no encontrada.'}, status=status.HTTP_404_NOT_FOUND)

        if anchor_request.requester_id != request.user.id and not request.user.is_staff:
            return Response({'error': 'Permiso denegado.'}, status=status.HTTP_403_FORBIDDEN)

        payments = CryptoPayment.objects.filter(anchor_request=anchor_request).order_by('-created_at')[:10]
        client = NOWPaymentsClient()
        if client.configured:
            refreshed = []
            for payment in payments:
                if payment.payment_status in OPEN_PAYMENT_STATUSES:
                    try:
                        payment = refresh_crypto_payment_from_nowpayments(payment)
                    except NOWPaymentsError as exc:
                        logger.warning(
                            'Could not refresh payment %s for anchor_request %s: %s',
                            payment.id,
                            request_id,
                            exc,
                        )
                refreshed.append(payment)
            payments = refreshed
        return Response(CryptoPaymentSerializer(payments, many=True).data)


class AnchorRequestBchPaymentView(APIView):
    """
    GET  — current pending/paid BCH direct order for an anchor request.
    POST — create or reuse a BCH exact-amount order.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request, request_id):
        try:
            anchor_request = TranscriptAnchorRequest.objects.get(pk=request_id)
        except TranscriptAnchorRequest.DoesNotExist:
            return Response({'error': 'Solicitud no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        if anchor_request.requester_id != request.user.id and not request.user.is_staff:
            return Response({'error': 'Permiso denegado.'}, status=status.HTTP_403_FORBIDDEN)

        payment = (
            BchDirectPayment.objects.filter(anchor_request=anchor_request)
            .order_by('-created_at')
            .first()
        )
        if payment is None:
            return Response({
                'payment': None,
                'bch_direct_enabled': is_bch_direct_configured(),
                'bch_network': get_bch_network(),
            })
        payment.mark_expired_if_needed()
        return Response({
            'payment': BchDirectPaymentSerializer(payment).data,
            'bch_direct_enabled': is_bch_direct_configured(),
            'bch_network': get_bch_network(),
            'request': TranscriptAnchorRequestSerializer(anchor_request).data,
        })

    def post(self, request, request_id):
        try:
            anchor_request = TranscriptAnchorRequest.objects.select_related(
                'content', 'requester'
            ).get(pk=request_id)
        except TranscriptAnchorRequest.DoesNotExist:
            return Response({'error': 'Solicitud no encontrada.'}, status=status.HTTP_404_NOT_FOUND)

        try:
            payment = create_or_reuse_bch_payment(
                anchor_request=anchor_request,
                user=request.user,
            )
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='create_anchor_bch', request_id=request_id, user_id=request.user.id,
            )
        except BchPaymentError as exc:
            return _bch_error_response(
                exc, action='create_anchor_bch', request_id=request_id, user_id=request.user.id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='create_anchor_bch',
                public_message='No se pudo crear la orden BCH. Inténtalo de nuevo.',
                request_id=request_id,
                user_id=request.user.id,
            )

        return Response(
            BchDirectPaymentSerializer(payment).data,
            status=status.HTTP_201_CREATED,
        )


class AnchorRequestTokenPaymentView(APIView):
    """Pay a transcript anchor request with platform tokens ($1 → face-value tokens)."""

    permission_classes = [IsAuthenticated]

    def post(self, request, request_id):
        try:
            anchor_request = TranscriptAnchorRequest.objects.select_related(
                'content', 'requester'
            ).get(pk=request_id)
        except TranscriptAnchorRequest.DoesNotExist:
            return Response({'error': 'Solicitud no encontrada.'}, status=status.HTTP_404_NOT_FOUND)

        try:
            paid = pay_anchor_request_with_tokens(
                anchor_request=anchor_request,
                user=request.user,
            )
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='pay_anchor_tokens', request_id=request_id, user_id=request.user.id,
            )
        except InsufficientTokenBalance as exc:
            return Response(
                {
                    'error': str(exc),
                    'code': 'insufficient_tokens',
                    'required': exc.required,
                    'available': exc.available,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        except ValueError as exc:
            return _validation_error_response(
                exc, action='pay_anchor_tokens', request_id=request_id, user_id=request.user.id,
            )

        from profiles.models import Profile

        balance = (
            Profile.objects.filter(user_id=request.user.id)
            .values_list('token_balance', flat=True)
            .first()
        )

        return Response({
            'request': TranscriptAnchorRequestSerializer(paid).data,
            'token_balance': balance if balance is not None else 0,
            'tokens_spent': tokens_required_for_usd(
                float(paid.price_amount or getattr(settings, 'ANCHOR_REQUEST_PRICE_USD', 1))
            ),
        })


class AnchorRequestBchVerifyView(APIView):
    """User-triggered on-chain verification for a BCH direct order."""

    permission_classes = [IsAuthenticated]

    def post(self, request, request_id):
        try:
            anchor_request = TranscriptAnchorRequest.objects.select_related(
                'content', 'requester'
            ).get(pk=request_id)
        except TranscriptAnchorRequest.DoesNotExist:
            return Response({'error': 'Solicitud no encontrada.'}, status=status.HTTP_404_NOT_FOUND)

        try:
            payment = verify_bch_payment(
                anchor_request=anchor_request,
                user=request.user,
                payment_txid=_request_bch_txid(request),
            )
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='verify_anchor_bch', request_id=request_id, user_id=request.user.id,
            )
        except BchPaymentError as exc:
            return _bch_error_response(
                exc, action='verify_anchor_bch', request_id=request_id, user_id=request.user.id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='verify_anchor_bch',
                public_message='No se pudo verificar el pago BCH. Inténtalo de nuevo.',
                request_id=request_id,
                user_id=request.user.id,
            )

        anchor_request.refresh_from_db()
        return Response({
            'payment': BchDirectPaymentSerializer(payment).data,
            'request': TranscriptAnchorRequestSerializer(anchor_request).data,
        })


@method_decorator(csrf_exempt, name='dispatch')
class NOWPaymentsIPNView(APIView):
    """Instant Payment Notification webhook from NOWPayments."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        try:
            raw = request.body.decode('utf-8') if request.body else ''
            body = json.loads(raw) if raw else {}
        except (json.JSONDecodeError, TypeError, UnicodeDecodeError) as exc:
            logger.warning('NOWPayments IPN rejected: invalid JSON (%s)', exc)
            return Response({'error': 'Invalid JSON'}, status=status.HTTP_400_BAD_REQUEST)

        signature = request.headers.get('x-nowpayments-sig', '')
        client = NOWPaymentsClient()

        if getattr(settings, 'ENVIRONMENT', '') == 'PRODUCTION' and not client.ipn_secret:
            logger.error('NOWPayments IPN rejected: IPN secret not configured in production')
            return Response({'error': 'IPN not configured'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

        if not client.ipn_secret:
            logger.warning('NOWPayments IPN accepted without signature verification (dev only)')
        elif not signature:
            logger.warning('NOWPayments IPN rejected: missing signature for order %s', body.get('order_id'))
            return Response({'error': 'Missing signature'}, status=status.HTTP_403_FORBIDDEN)
        elif not client.verify_ipn_signature(body, signature):
            logger.warning('NOWPayments IPN signature mismatch for order %s', body.get('order_id'))
            return Response({'error': 'Invalid signature'}, status=status.HTTP_403_FORBIDDEN)

        order_id = body.get('order_id')
        payment = _find_crypto_payment_for_ipn(body)
        if payment is None:
            logger.warning(
                'IPN for unknown payment (order_id=%s, invoice_id=%s, payment_id=%s)',
                order_id,
                body.get('invoice_id'),
                body.get('payment_id'),
            )
            return Response({'status': 'ignored'}, status=status.HTTP_200_OK)

        sync_payment_from_provider(payment, body)
        logger.info(
            'IPN processed for order %s — status %s',
            payment.order_id,
            body.get('payment_status'),
        )
        return Response({'status': 'ok'})


def _latest_bch_for(**filters):
    payment = (
        BchDirectPayment.objects.filter(**filters)
        .order_by('-created_at')
        .first()
    )
    if payment:
        payment.mark_expired_if_needed()
    return payment


class AdminBchCatalogView(APIView):
    """Staff dashboard: knowledge paths and topics that can be sold."""

    permission_classes = [IsAuthenticated, IsAdminUser]

    def get(self, request):
        paths = KnowledgePath.objects.select_related('author').order_by('title')
        topics = Topic.objects.select_related('creator').order_by('title')
        configured = is_bch_direct_configured()
        return Response({
            'bch_direct_configured': configured,
            'bch_direct_enabled': configured,
            'bch_network': get_bch_network(),
            'knowledge_paths': [
                {
                    'id': path.id,
                    'title': path.title,
                    'author': path.author.username if path.author_id else None,
                    'is_visible': path.is_visible,
                    'reference_price': path.reference_price or 0,
                    'is_paid_path': path.is_paid_path,
                    'sales_enabled': path.sales_enabled,
                    'is_for_sale': path.is_for_sale,
                    'bch_direct_available': bool(configured and path.is_for_sale),
                }
                for path in paths
            ],
            'topics': [
                {
                    'id': topic.id,
                    'title': topic.title,
                    'creator': topic.creator.username if topic.creator_id else None,
                    'is_public': topic.is_public,
                    'chat_enabled': topic.chat_enabled,
                    'reference_price': topic.reference_price or 0,
                    'is_paid_topic': topic.is_paid_topic,
                    'sales_enabled': topic.sales_enabled,
                    'is_for_sale': topic.is_for_sale,
                    'bch_direct_available': bool(configured and topic.is_for_sale),
                }
                for topic in topics
            ],
        })


class AdminKnowledgePathBchView(APIView):
    """Staff: set path price and activate/deactivate selling on a knowledge path."""

    permission_classes = [IsAuthenticated, IsAdminUser]

    def patch(self, request, pk):
        path = KnowledgePath.objects.select_related('author').filter(pk=pk).first()
        if path is None:
            return Response({'error': 'Camino no encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        update_fields = ['updated_at']
        if 'reference_price' in request.data:
            try:
                price = float(request.data.get('reference_price') or 0)
            except (TypeError, ValueError):
                return Response(
                    {'error': 'El precio debe ser un número.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if price < 0:
                return Response(
                    {'error': 'El precio no puede ser negativo.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            path.reference_price = price
            update_fields.append('reference_price')
            if price <= 0:
                path.sales_enabled = False
                update_fields.append('sales_enabled')

        if 'sales_enabled' in request.data or 'bch_direct_enabled' in request.data:
            enabled = bool(
                request.data['sales_enabled']
                if 'sales_enabled' in request.data
                else request.data.get('bch_direct_enabled')
            )
            # Re-evaluate paid state after possible price update above.
            is_paid = bool(path.reference_price and path.reference_price > 0)
            if enabled and not is_paid:
                return Response(
                    {'error': 'Define un precio mayor a 0 en el camino antes de activar la venta.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            path.sales_enabled = enabled
            update_fields.append('sales_enabled')
        elif 'reference_price' not in request.data:
            return Response(
                {'error': 'Falta sales_enabled o reference_price.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        path.save(update_fields=list(dict.fromkeys(update_fields)))
        return Response({
            'id': path.id,
            'title': path.title,
            'reference_price': path.reference_price or 0,
            'is_paid_path': path.is_paid_path,
            'sales_enabled': path.sales_enabled,
            'is_for_sale': path.is_for_sale,
            'bch_direct_available': bool(
                is_bch_direct_configured() and path.is_for_sale
            ),
        })


class AdminTopicBchView(APIView):
    """Staff: set Consultas price and activate/deactivate selling on a topic."""

    permission_classes = [IsAuthenticated, IsAdminUser]

    def patch(self, request, pk):
        topic = Topic.objects.select_related('creator').filter(pk=pk).first()
        if topic is None:
            return Response({'error': 'Tema no encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        update_fields = ['updated_at']
        if 'reference_price' in request.data:
            try:
                price = float(request.data.get('reference_price') or 0)
            except (TypeError, ValueError):
                return Response(
                    {'error': 'El precio debe ser un número.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if price < 0:
                return Response(
                    {'error': 'El precio no puede ser negativo.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            topic.reference_price = price
            update_fields.append('reference_price')
            if price <= 0:
                topic.sales_enabled = False
                update_fields.append('sales_enabled')

        if 'sales_enabled' in request.data or 'bch_direct_enabled' in request.data:
            enabled = bool(
                request.data['sales_enabled']
                if 'sales_enabled' in request.data
                else request.data.get('bch_direct_enabled')
            )
            # Re-evaluate paid state after possible price update above.
            is_paid = bool(topic.reference_price and topic.reference_price > 0)
            if enabled and not is_paid:
                return Response(
                    {'error': 'Define un precio mayor a 0 antes de activar la venta.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            topic.sales_enabled = enabled
            update_fields.append('sales_enabled')

        topic.save(update_fields=list(dict.fromkeys(update_fields)))
        return Response({
            'id': topic.id,
            'title': topic.title,
            'reference_price': topic.reference_price or 0,
            'is_paid_topic': topic.is_paid_topic,
            'sales_enabled': topic.sales_enabled,
            'is_for_sale': topic.is_for_sale,
            'bch_direct_available': bool(
                is_bch_direct_configured() and topic.is_for_sale
            ),
        })


class AdminBchOrdersView(APIView):
    """Staff inbox of BCH orders that may need manual TXID confirmation."""

    permission_classes = [IsAuthenticated, IsAdminUser]

    def get(self, request):
        raw = (request.query_params.get('status') or '').strip()
        statuses = [s.strip() for s in raw.split(',') if s.strip()] or None
        try:
            limit = int(request.query_params.get('limit') or 50)
        except (TypeError, ValueError):
            limit = 50
        orders = list_staff_bch_orders(statuses=statuses, limit=limit)
        return Response({
            'orders': AdminBchOrderSerializer(orders, many=True).data,
            'bch_network': get_bch_network(),
            'bch_direct_configured': is_bch_direct_configured(),
        })


class AdminBchOrderConfirmView(APIView):
    """Staff: unlock entitlement after manually checking a reported TXID."""

    permission_classes = [IsAuthenticated, IsAdminUser]

    def post(self, request, pk):
        txid = request.data.get('txid') or request.data.get('payment_txid')
        try:
            payment = manual_confirm_bch_payment(
                payment_id=pk,
                txid=txid,
                staff_user=request.user,
            )
        except BchPaymentError as exc:
            return _bch_error_response(exc, action='confirm_bch_order', payment_id=pk)
        except PermissionError as exc:
            return _permission_error_response(exc, action='confirm_bch_order', payment_id=pk)
        except Exception as exc:  # noqa: BLE001
            return _unexpected_payment_error_response(
                exc,
                action='confirm_bch_order',
                public_message='No se pudo confirmar el pago BCH. Inténtalo de nuevo.',
                payment_id=pk,
            )
        return Response({
            'payment': AdminBchOrderSerializer(payment).data,
            'detail': 'Pago BCH confirmado. El acceso quedó desbloqueado.',
        })


class BchOrderReportTxidView(APIView):
    """
    Buyer: report an on-chain TXID after auto-verify failed.

    Stores the report for the staff dashboard and notifies admins (email +
    in-app) and the product owner (in-app).
    """

    permission_classes = [AllowAny]

    def post(self, request, pk):
        txid = request.data.get('txid') or request.data.get('payment_txid')
        note = request.data.get('note') or request.data.get('message') or ''
        try:
            payment, should_notify = report_bch_payment_txid(
                payment_id=pk,
                txid=txid,
                user=request.user,
                note=note,
                checkout_token=_checkout_token(request),
            )
        except BchPaymentError as exc:
            return _bch_error_response(exc, action='report_bch_txid', payment_id=pk)
        except PermissionError as exc:
            return _permission_error_response(exc, action='report_bch_txid', payment_id=pk)
        except Exception as exc:  # noqa: BLE001
            return _unexpected_payment_error_response(
                exc,
                action='report_bch_txid',
                public_message='No se pudo registrar el TXID. Inténtalo de nuevo.',
                payment_id=pk,
            )

        if should_notify:
            try:
                from utils.notification_utils import notify_bch_txid_reported
                notify_bch_txid_reported(payment, note=note)
            except Exception:  # noqa: BLE001
                logger.exception(
                    'Failed notifying after BCH TXID report payment_id=%s',
                    pk,
                )

        return Response({
            'payment': BchDirectPaymentSerializer(payment).data,
            'reported_txid': (payment.provider_payload or {}).get('reported_txid'),
            'notified': should_notify,
            'detail': (
                'TXID registrado. Avisamos al staff y al dueño del producto.'
                if should_notify
                else 'TXID actualizado (ya lo habías reportado).'
            ),
        })


class PathPurchaseBchPaymentView(APIView):
    permission_classes = [IsAuthenticated]

    def _get_purchase(self, request, purchase_id):
        try:
            return KnowledgePathPurchase.objects.select_related(
                'knowledge_path', 'user'
            ).get(pk=purchase_id)
        except KnowledgePathPurchase.DoesNotExist:
            return None

    def get(self, request, purchase_id):
        purchase = self._get_purchase(request, purchase_id)
        if purchase is None:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        path = purchase.knowledge_path
        if (
            purchase.user_id != request.user.id
            and path.author_id != request.user.id
            and not request.user.is_staff
        ):
            return Response({'error': 'Permiso denegado.'}, status=status.HTTP_403_FORBIDDEN)
        payment = _latest_bch_for(path_purchase=purchase)
        return Response({
            'payment': BchDirectPaymentSerializer(payment).data if payment else None,
            'bch_direct_enabled': is_bch_direct_configured() and path.is_for_sale,
            'bch_network': get_bch_network(),
        })

    def post(self, request, purchase_id):
        purchase = self._get_purchase(request, purchase_id)
        if purchase is None:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        try:
            payment = create_or_reuse_bch_payment(user=request.user, path_purchase=purchase)
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='create_path_bch', purchase_id=purchase_id, user_id=request.user.id,
            )
        except BchPaymentError as exc:
            return _bch_error_response(
                exc, action='create_path_bch', purchase_id=purchase_id, user_id=request.user.id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='create_path_bch',
                public_message='No se pudo crear la orden BCH. Inténtalo de nuevo.',
                purchase_id=purchase_id,
                user_id=request.user.id,
            )
        return Response(BchDirectPaymentSerializer(payment).data, status=status.HTTP_201_CREATED)


class PathPurchaseBchVerifyView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, purchase_id):
        try:
            purchase = KnowledgePathPurchase.objects.select_related(
                'knowledge_path', 'user'
            ).get(pk=purchase_id)
        except KnowledgePathPurchase.DoesNotExist:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        try:
            payment = verify_bch_payment(
                user=request.user,
                path_purchase=purchase,
                payment_txid=_request_bch_txid(request),
            )
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='verify_path_bch', purchase_id=purchase_id, user_id=request.user.id,
            )
        except BchPaymentError as exc:
            return _bch_error_response(
                exc, action='verify_path_bch', purchase_id=purchase_id, user_id=request.user.id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='verify_path_bch',
                public_message='No se pudo verificar el pago BCH. Inténtalo de nuevo.',
                purchase_id=purchase_id,
                user_id=request.user.id,
            )
        purchase.refresh_from_db()
        return Response({
            'payment': BchDirectPaymentSerializer(payment).data,
            'purchase': {
                'id': purchase.id,
                'payment_status': purchase.payment_status,
                'is_paid': purchase.is_paid,
            },
        })


class TopicPurchaseBchPaymentView(APIView):
    permission_classes = [IsAuthenticated]

    def _get_purchase(self, purchase_id):
        try:
            return TopicPurchase.objects.select_related('topic', 'user').get(pk=purchase_id)
        except TopicPurchase.DoesNotExist:
            return None

    def get(self, request, purchase_id):
        purchase = self._get_purchase(purchase_id)
        if purchase is None:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        topic = purchase.topic
        if (
            purchase.user_id != request.user.id
            and not topic.is_moderator_or_creator(request.user)
            and not request.user.is_staff
        ):
            return Response({'error': 'Permiso denegado.'}, status=status.HTTP_403_FORBIDDEN)
        payment = _latest_bch_for(topic_purchase=purchase)
        return Response({
            'payment': BchDirectPaymentSerializer(payment).data if payment else None,
            'bch_direct_enabled': is_bch_direct_configured() and topic.is_for_sale,
            'bch_network': get_bch_network(),
        })

    def post(self, request, purchase_id):
        purchase = self._get_purchase(purchase_id)
        if purchase is None:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        try:
            payment = create_or_reuse_bch_payment(user=request.user, topic_purchase=purchase)
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='create_topic_bch', purchase_id=purchase_id, user_id=request.user.id,
            )
        except BchPaymentError as exc:
            return _bch_error_response(
                exc, action='create_topic_bch', purchase_id=purchase_id, user_id=request.user.id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='create_topic_bch',
                public_message='No se pudo crear la orden BCH. Inténtalo de nuevo.',
                purchase_id=purchase_id,
                user_id=request.user.id,
            )
        return Response(BchDirectPaymentSerializer(payment).data, status=status.HTTP_201_CREATED)


class TopicPurchaseBchVerifyView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, purchase_id):
        try:
            purchase = TopicPurchase.objects.select_related('topic', 'user').get(pk=purchase_id)
        except TopicPurchase.DoesNotExist:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        try:
            payment = verify_bch_payment(
                user=request.user,
                topic_purchase=purchase,
                payment_txid=_request_bch_txid(request),
            )
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='verify_topic_bch', purchase_id=purchase_id, user_id=request.user.id,
            )
        except BchPaymentError as exc:
            return _bch_error_response(
                exc, action='verify_topic_bch', purchase_id=purchase_id, user_id=request.user.id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='verify_topic_bch',
                public_message='No se pudo verificar el pago BCH. Inténtalo de nuevo.',
                purchase_id=purchase_id,
                user_id=request.user.id,
            )
        purchase.refresh_from_db()
        return Response({
            'payment': BchDirectPaymentSerializer(payment).data,
            'purchase': {
                'id': purchase.id,
                'payment_status': purchase.payment_status,
                'is_paid': purchase.is_paid,
            },
        })


def _get_token_purchase(purchase_id):
    try:
        return TokenPurchase.objects.select_related('package', 'user').get(pk=purchase_id)
    except TokenPurchase.DoesNotExist:
        return None


class TokenPackageListView(APIView):
    """Active platform token packages, cheapest first via sort_order."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        packages = TokenPackage.objects.filter(is_active=True).order_by(
            'sort_order', 'token_amount', 'id',
        )
        return Response(TokenPackageSerializer(packages, many=True).data)


class TokenPurchaseListCreateView(APIView):
    """List own token purchases, or start a new package purchase."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        purchases = TokenPurchase.objects.filter(user=request.user).order_by('-created_at')[:50]
        return Response(TokenPurchaseSerializer(purchases, many=True).data)

    def post(self, request):
        package_id = request.data.get('package_id') or request.data.get('package')
        try:
            package = TokenPackage.objects.get(pk=package_id)
        except (TokenPackage.DoesNotExist, TypeError, ValueError):
            return Response({'error': 'Paquete no encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        try:
            purchase = create_token_purchase(package=package, user=request.user)
        except ValueError as exc:
            return _validation_error_response(
                exc, action='create_token_purchase', package_id=package_id, user_id=request.user.id,
            )
        return Response(TokenPurchaseSerializer(purchase).data, status=status.HTTP_201_CREATED)


class TokenPurchaseCancelView(APIView):
    """Buyer cancels a pending token package purchase."""

    permission_classes = [IsAuthenticated]

    def post(self, request, purchase_id):
        purchase = _get_token_purchase(purchase_id)
        if purchase is None:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        try:
            purchase = cancel_token_purchase(token_purchase=purchase, user=request.user)
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='cancel_token_purchase', purchase_id=purchase_id, user_id=request.user.id,
            )
        except ValueError as exc:
            return _validation_error_response(
                exc, action='cancel_token_purchase', purchase_id=purchase_id, user_id=request.user.id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='cancel_token_purchase',
                public_message='No se pudo cancelar la orden. Inténtalo de nuevo.',
                purchase_id=purchase_id,
                user_id=request.user.id,
            )
        return Response(TokenPurchaseSerializer(purchase).data)


class TokenPurchasePaymentView(APIView):
    """Create or refresh a NOWPayments invoice for a token package purchase."""

    permission_classes = [IsAuthenticated]

    def post(self, request, purchase_id):
        pay_currency = (request.data.get('pay_currency') or '').lower().strip() or None
        purchase = _get_token_purchase(purchase_id)
        if purchase is None:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        try:
            payment = create_token_purchase_payment(
                token_purchase=purchase,
                pay_currency=pay_currency,
                user=request.user,
            )
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='create_token_payment', purchase_id=purchase_id, user_id=request.user.id,
            )
        except ValueError as exc:
            return _validation_error_response(
                exc, action='create_token_payment', purchase_id=purchase_id, user_id=request.user.id,
            )
        except NOWPaymentsError as exc:
            return _nowpayments_error_response(
                exc, action='create_token_payment', purchase_id=purchase_id, user_id=request.user.id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='create_token_payment',
                public_message='No se pudo iniciar el pago. Inténtalo de nuevo.',
                purchase_id=purchase_id,
                user_id=request.user.id,
            )
        return Response(CryptoPaymentSerializer(payment).data, status=status.HTTP_201_CREATED)


class TokenPurchasePaymentsListView(APIView):
    """List NOWPayments invoices for a token package purchase."""

    permission_classes = [IsAuthenticated]

    def get(self, request, purchase_id):
        purchase = _get_token_purchase(purchase_id)
        if purchase is None:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        if purchase.user_id != request.user.id and not request.user.is_staff:
            return Response({'error': 'Permiso denegado.'}, status=status.HTTP_403_FORBIDDEN)

        payments = CryptoPayment.objects.filter(token_purchase=purchase).order_by('-created_at')[:10]
        client = NOWPaymentsClient()
        if client.configured:
            refreshed = []
            for payment in payments:
                if payment.payment_status in OPEN_PAYMENT_STATUSES:
                    try:
                        payment = refresh_crypto_payment_from_nowpayments(payment)
                    except NOWPaymentsError as exc:
                        logger.warning(
                            'Could not refresh payment %s for token_purchase %s: %s',
                            payment.id,
                            purchase_id,
                            exc,
                        )
                refreshed.append(payment)
            payments = refreshed
        return Response(CryptoPaymentSerializer(payments, many=True).data)


class TokenPurchaseBchPaymentView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, purchase_id):
        purchase = _get_token_purchase(purchase_id)
        if purchase is None:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        if purchase.user_id != request.user.id and not request.user.is_staff:
            return Response({'error': 'Permiso denegado.'}, status=status.HTTP_403_FORBIDDEN)
        payment = _latest_bch_for(token_purchase=purchase)
        return Response({
            'payment': BchDirectPaymentSerializer(payment).data if payment else None,
            'bch_direct_enabled': is_bch_direct_configured(),
            'bch_network': get_bch_network(),
        })

    def post(self, request, purchase_id):
        purchase = _get_token_purchase(purchase_id)
        if purchase is None:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        try:
            payment = create_or_reuse_bch_payment(user=request.user, token_purchase=purchase)
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='create_token_bch', purchase_id=purchase_id, user_id=request.user.id,
            )
        except BchPaymentError as exc:
            return _bch_error_response(
                exc, action='create_token_bch', purchase_id=purchase_id, user_id=request.user.id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='create_token_bch',
                public_message='No se pudo crear la orden BCH. Inténtalo de nuevo.',
                purchase_id=purchase_id,
                user_id=request.user.id,
            )
        return Response(BchDirectPaymentSerializer(payment).data, status=status.HTTP_201_CREATED)


class TokenPurchaseBchVerifyView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, purchase_id):
        purchase = _get_token_purchase(purchase_id)
        if purchase is None:
            return Response({'error': 'Compra no encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        try:
            payment = verify_bch_payment(
                user=request.user,
                token_purchase=purchase,
                payment_txid=_request_bch_txid(request),
            )
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='verify_token_bch', purchase_id=purchase_id, user_id=request.user.id,
            )
        except BchPaymentError as exc:
            return _bch_error_response(
                exc, action='verify_token_bch', purchase_id=purchase_id, user_id=request.user.id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='verify_token_bch',
                public_message='No se pudo verificar el pago BCH. Inténtalo de nuevo.',
                purchase_id=purchase_id,
                user_id=request.user.id,
            )
        purchase.refresh_from_db()
        return Response({
            'payment': BchDirectPaymentSerializer(payment).data,
            'purchase': {
                'id': purchase.id,
                'payment_status': purchase.payment_status,
                'is_paid': purchase.is_paid,
                'token_amount': purchase.token_amount,
                'bonus_tokens': purchase.bonus_tokens,
                'total_tokens': purchase.total_tokens,
            },
        })


class PayphonePaymentCreateView(APIView):
    """Create a Payphone Botón de pago order for a product entitlement."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        kind = request.data.get('kind') or request.data.get('paymentTarget', {}).get('kind')
        purchase_id = (
            request.data.get('purchaseId')
            or request.data.get('purchase_id')
            or request.data.get('paymentTarget', {}).get('purchaseId')
        )
        try:
            target = resolve_payphone_target(
                kind=kind, purchase_id=purchase_id, user=request.user,
            )
            payment = create_or_reuse_payphone_payment(user=request.user, **target)
        except PermissionError as exc:
            return _permission_error_response(
                exc, action='create_payphone', kind=kind, purchase_id=purchase_id,
                user_id=request.user.id,
            )
        except ValueError as exc:
            return _validation_error_response(
                exc, action='create_payphone', kind=kind, purchase_id=purchase_id,
                user_id=request.user.id,
            )
        except PayphoneError as exc:
            return _payphone_error_response(
                exc, action='create_payphone', kind=kind, purchase_id=purchase_id,
                user_id=request.user.id,
            )
        except Exception as exc:
            return _unexpected_payment_error_response(
                exc,
                action='create_payphone',
                public_message='No se pudo iniciar el pago con tarjeta. Inténtalo de nuevo.',
                kind=kind,
                purchase_id=purchase_id,
                user_id=request.user.id,
            )
        return Response(PayphonePaymentSerializer(payment).data, status=status.HTTP_201_CREATED)


class PayphonePaymentDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, payment_id):
        from payments.models import PayphonePayment

        try:
            payment = PayphonePayment.objects.get(pk=payment_id)
        except PayphonePayment.DoesNotExist:
            return Response({'error': 'Pago no encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        buyer = payment.buyer
        if not buyer or (buyer.id != request.user.id and not request.user.is_staff):
            return Response({'error': 'No autorizado.'}, status=status.HTTP_403_FORBIDDEN)
        payment.mark_expired_if_needed()
        return Response(PayphonePaymentSerializer(payment).data)


class PayphoneReturnView(APIView):
    """
    Browser return URL after Payphone checkout.

    Confirms the transaction (required within 5 minutes) and redirects to the frontend.
    """

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        from django.shortcuts import redirect

        transaction_id = request.query_params.get('id') or request.GET.get('id')
        client_transaction_id = (
            request.query_params.get('clientTransactionId')
            or request.GET.get('clientTransactionId')
            or request.query_params.get('clientTxId')
            or request.GET.get('clientTxId')
        )
        try:
            _payment, redirect_url = confirm_payphone_return(
                transaction_id=transaction_id,
                client_transaction_id=client_transaction_id,
            )
        except ValueError as exc:
            logger.info('Payphone return rejected: %s', exc)
            from payments.payphone_services import _result_redirect_url
            return redirect(_result_redirect_url(status='failed', message=str(exc)))
        except PayphoneError as exc:
            logger.warning('Payphone return confirm failed: %s', exc)
            from payments.payphone_services import _result_redirect_url
            return redirect(_result_redirect_url(status='failed', message=str(exc)))
        except Exception as exc:
            logger.error('Unexpected Payphone return error: %s', exc, exc_info=True)
            from payments.payphone_services import _result_redirect_url
            return redirect(_result_redirect_url(
                status='failed',
                message='No se pudo confirmar el pago. Contacta soporte si te cobraron.',
            ))
        return redirect(redirect_url)
