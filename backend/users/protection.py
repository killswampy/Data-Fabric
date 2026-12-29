"""Login throttling shared by the API and Django admin."""
import logging
import secrets
import time
from contextlib import contextmanager
from threading import Lock
from unicodedata import normalize

from django.conf import settings
from django.contrib.auth.forms import AuthenticationForm
from django.core.cache import caches
from django.core.exceptions import ValidationError
from django.utils.crypto import salted_hmac
from redis import RedisError

from core.limits import Unavailable, client, limited

log = logging.getLogger("django.security.login")
locks = [Lock() for _ in range(64)]
WINDOW = 2 * 3600
DEVICE_AGE = 30 * 86400
DEVICE_COOKIE = "fabric_device"
CAPTCHA_AGE = 300


def fingerprint(value):
    return salted_hmac("fabric.login", value, algorithm="sha256").hexdigest()


def ip_limited(request):
    address = request.META.get("REMOTE_ADDR", "")
    if limited("auth:" + address, 60, 60):
        log.warning("login_ip_limit source=%s", fingerprint(address)[:16])
        return True
    return False


def cooldown(count):
    return 3600 if count >= 15 else 900 if count >= 10 else 60 if count >= 5 else 0


@contextmanager
def serialized(account):
    # Serialize password checks for one identity, including concurrent API/admin requests.
    if settings.REDIS_URL:
        lock = client(settings.REDIS_URL).lock("fabric:login:" + account, timeout=30, blocking_timeout=2)
        acquired = lock.acquire()
    else:
        lock = locks[int(account[:4], 16) % len(locks)]
        acquired = lock.acquire(timeout=2)
    if not acquired:
        raise Unavailable
    try:
        yield
    finally:
        lock.release()


def challenge(cache, key, delay=0):
    a, b = secrets.randbelow(20) + 1, secrets.randbelow(20) + 1
    token = secrets.token_urlsafe(24)
    cache.set("captcha:" + token, (key, str(a + b)), CAPTCHA_AGE + delay)
    return {"token": token, "question": f"{a} + {b} = ?"}


def verified(cache, key, data):
    token = data.get("captcha_token", "")
    if len(token) != 32 or not all(c.isascii() and (c.isalnum() or c in "_-") for c in token):
        return False
    saved = cache.get("captcha:" + token)
    if not saved or saved[0] != key:
        return False
    # The account lock covers both reading and consuming this challenge.
    cache.delete("captcha:" + token)
    return saved[1] == data.get("captcha_answer", "").strip()


class LoginProtection:
    retry_after = 0
    captcha = None
    status = 400
    device = None
    admin_login = False

    def clean(self):
        username = self.cleaned_data.get("username")
        if not username or not self.cleaned_data.get("password"):
            return super().clean()
        account = fingerprint(normalize("NFKC", username.strip()).casefold())
        ip = fingerprint(self.request.META.get("REMOTE_ADDR", ""))
        try:
            if self.admin_login and ip_limited(self.request):
                self.block(60)
            with serialized(account):
                return self.check_login(account, ip)
        except (Unavailable, RedisError) as exc:
            self.status = 503
            log.error("Login protection unavailable")
            raise ValidationError("Сервис временно недоступен. Повторите позже.") from exc

    def block(self, seconds):
        self.status = 429
        self.retry_after = seconds
        raise ValidationError("Слишком много попыток входа.")

    def check_login(self, account, ip):
        cache = caches["login"]
        known = self.request.get_signed_cookie(DEVICE_COOKIE, default="", salt="login-device",
                                               max_age=DEVICE_AGE) == account
        # A previous successful browser keeps an independent budget during a targeted lockout.
        key = ("known:" if known else "account:") + account
        count, until = cache.get(key, (0, 0))
        now = int(time.time())
        if until > now:
            self.block(until - now)
        binding = key + ":" + ip
        if count >= 3 and not verified(cache, binding, self.data):
            self.captcha = challenge(cache, binding)
            raise ValidationError("Решите пример для продолжения входа.")
        try:
            result = super().clean()
        except ValidationError:
            count += 1
            delay = cooldown(count) if count % 5 == 0 else 0
            cache.set(key, (count, int(time.time()) + delay), WINDOW)
            if count >= 3:
                log.warning("login_failed account=%s source=%s admin=%s failures=%d cooldown=%d",
                            account[:16], ip[:16], self.admin_login, count, delay)
                self.captcha = challenge(cache, binding, delay)
            if delay:
                self.block(delay)
            raise
        cache.delete_many(["known:" + account, "account:" + account])
        self.device = account
        return result

    def finish(self, response):
        if self.retry_after:
            response["Retry-After"] = str(self.retry_after)
        if self.device:
            response.set_signed_cookie(DEVICE_COOKIE, self.device, salt="login-device",
                                       max_age=DEVICE_AGE, httponly=True, samesite="Lax",
                                       secure=self.request.is_secure() or settings.SESSION_COOKIE_SECURE)
        return response


class LoginForm(LoginProtection, AuthenticationForm):
    pass
