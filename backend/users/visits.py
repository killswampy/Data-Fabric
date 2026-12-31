"""Public site activity only. Keep credentials, URLs and session keys out of analytics."""
from datetime import timedelta
from ipaddress import ip_address
import logging
import secrets

from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.db.models.functions import Greatest
from django.utils import timezone
from django.utils.crypto import salted_hmac

from .models import Visit

COOKIE = "fabric_visit"
RETENTION = 30
logger = logging.getLogger(__name__)


def record(request, response):
    now = timezone.now()
    day = timezone.localdate(now)
    token = request.get_signed_cookie(COOKIE, default=None)
    if not token:
        token = secrets.token_hex(16)
        response.set_signed_cookie(COOKIE, token, max_age=RETENTION * 86400,
                                   httponly=True, secure=request.is_secure(), samesite="Lax")
    # Waitress resolves forwarded addresses only for the configured trusted proxy.
    key = dict(day=day, ip=str(ip_address(request.META["REMOTE_ADDR"])),
               visitor=salted_hmac("visit", token, algorithm="sha256").hexdigest(),
               user_id=request.user.pk if request.user.is_authenticated else None)
    rows = Visit.objects.filter(**key)
    if not rows.update(last_seen=Greatest("last_seen", now)):
        try:
            with transaction.atomic():
                Visit.objects.create(**key, first_seen=now, last_seen=now)
        except IntegrityError:
            if not rows.update(last_seen=Greatest("last_seen", now)):
                raise
    if cache.add("visit-prune", True, 3600):
        Visit.objects.filter(day__lte=day - timedelta(days=RETENTION)).delete()


def visit_middleware(get_response):
    def middleware(request):
        response = get_response(request)
        path = request.path_info
        if (200 <= response.status_code < 300 and request.method != "HEAD"
                and (path == "/" or path.startswith("/api/"))
                and not path.endswith(("/progress/", "/budget/", "/me/"))):
            try:
                record(request, response)
            except Exception:
                # A statistics failure must not turn a successful registration into a 500.
                logger.warning("Visit statistics unavailable")
        return response
    return middleware
