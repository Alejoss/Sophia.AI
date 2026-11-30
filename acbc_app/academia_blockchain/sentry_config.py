"""
Sentry configuration for Sophia.AI Academia Blockchain application.
Initializes when SENTRY_DSN is set (e.g. production / beta).
"""

import os
import logging


def _exception_fqn(exc_type):
    if exc_type is None:
        return ""
    return f"{getattr(exc_type, '__module__', '')}.{getattr(exc_type, '__name__', '')}"


# Expected client/auth/validation exceptions: do not open Sentry issues if they slip through as events.
_SUPPRESSED_EXCEPTION_FQNS = frozenset(
    {
        "django.http.Http404",
        "django.core.exceptions.PermissionDenied",
        "django.core.exceptions.ValidationError",
        "rest_framework.exceptions.AuthenticationFailed",
        "rest_framework.exceptions.NotAuthenticated",
        "rest_framework.exceptions.PermissionDenied",
        "rest_framework.exceptions.ValidationError",
        "rest_framework.exceptions.NotFound",
        "rest_framework.exceptions.ParseError",
        "jwt.exceptions.ExpiredSignatureError",
        "jwt.exceptions.InvalidTokenError",
        "jwt.exceptions.DecodeError",
        "rest_framework_simplejwt.exceptions.TokenError",
    }
)


# Environments that must NOT report to Sentry (local development / tests).
# Sentry is reserved for production / beta, so development noise (e.g. transient
# SyntaxError picked up by the runserver auto-reloader) does not create issues
# or trigger alert emails.
_DISABLED_SENTRY_ENVIRONMENTS = frozenset(
    {"development", "dev", "local", "test", "testing"}
)


def _sentry_before_send(event, hint):
    """
    Drop noise from expected 4xx-class failures. Prefer fixing log levels at the source;
    this is a safety net for logging integration and uncaught handler edge cases.
    """
    exc_info = hint.get("exc_info")
    if exc_info and exc_info[0] is not None:
        if _exception_fqn(exc_info[0]) in _SUPPRESSED_EXCEPTION_FQNS:
            return None
    return event


def configure_sentry():
    """
    Configure Sentry for error tracking and performance monitoring.
    Call from settings.py when SENTRY_DSN is set.
    """
    dsn = os.environ.get("SENTRY_DSN", "").strip()
    if not dsn:
        return

    # Only report from production / beta. Skip local/development (and tests) so
    # dev-only noise does not open Sentry issues or send alert emails.
    env = os.environ.get("ENVIRONMENT", "development").strip()
    if env.lower() in _DISABLED_SENTRY_ENVIRONMENTS:
        logging.getLogger(__name__).info(
            "Sentry disabled for ENVIRONMENT=%s (enabled only in production/beta).",
            env,
        )
        return

    try:
        import sentry_sdk
        from sentry_sdk.integrations.django import DjangoIntegration
        from sentry_sdk.integrations.logging import LoggingIntegration
    except ImportError:
        logging.getLogger(__name__).warning('SENTRY_DSN is set but sentry_sdk is not installed; skipping Sentry.')
        return

    logger = logging.getLogger(__name__)
    sentry_logging = LoggingIntegration(
        level=logging.INFO,        # Capture info and above as breadcrumbs
        event_level=logging.ERROR  # Send errors as events
    )

    # Lower sample rates in production to control volume; use 1.0 for beta if desired.
    # sentry-sdk 3 dropped profiles_sample_rate and send_default_pii. Passing either
    # raises TypeError during Django setup and crash-loops Gunicorn.
    try:
        traces_sample_rate = float(os.environ.get("SENTRY_TRACES_SAMPLE_RATE", "0.1"))
        profiles_sample_rate = float(os.environ.get("SENTRY_PROFILES_SAMPLE_RATE", "0.0"))
    except ValueError:
        logger.exception("Invalid Sentry sample rate; continuing without Sentry.")
        return

    try:
        sentry_sdk.init(
            dsn=dsn,
            environment=env,
            integrations=[
                DjangoIntegration(),
                sentry_logging,
            ],
            traces_sample_rate=traces_sample_rate,
            profile_session_sample_rate=profiles_sample_rate,
            profile_lifecycle="trace",
            before_send=_sentry_before_send,
        )
    except Exception:
        logger.exception("Sentry failed to initialize; continuing without it.")


class SentryUserMiddleware:
    """
    Middleware to add user context to Sentry events.
    Only sets user when Sentry is initialized (SENTRY_DSN set).
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if os.environ.get("SENTRY_DSN", "").strip():
            try:
                import sentry_sdk
                if hasattr(request, 'user') and request.user.is_authenticated:
                    sentry_sdk.set_user({
                        "id": request.user.id,
                        "username": request.user.username,
                        "email": getattr(request.user, 'email', None) or "",
                    })
            except Exception:
                pass
        response = self.get_response(request)
        return response
