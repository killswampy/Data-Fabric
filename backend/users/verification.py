import secrets
import time

from django.core.cache import caches
from django.core.mail import send_mail
from django.http import JsonResponse
from redis import RedisError

from core.api import unavailable
from core.limits import Unavailable, limited
from .protection import fingerprint, serialized


def verify_registration(request, email, code):
    identity = fingerprint("signup:" + email)
    key = "signup:" + identity
    cache = caches["login"]
    try:
        if code is None:
            ip = fingerprint(request.META.get("REMOTE_ADDR", ""))
            if (limited("mail-ip:" + ip, 10, 3600)
                    or limited("mail-delay:" + identity, 1, 60)
                    or limited("mail-address:" + identity, 5, 3600)):
                return JsonResponse({"error": "Лимит отправки писем. Попробуйте позже."}, status=429)
            previous = cache.get(key)
            while True:
                value = f"{secrets.randbelow(1000000):06d}"
                digest = fingerprint(key + value)
                if not previous or not secrets.compare_digest(previous[0], digest):
                    break
            try:
                sent = send_mail("Подтверждение регистрации в Фабрике данных",
                    f"Код регистрации: {value}. Действует 10 минут. Никому его не сообщайте. "
                    "Если вы не регистрировались, проигнорируйте письмо.", None, [email])
            except (OSError, ValueError):
                sent = 0
            if not sent:
                return JsonResponse({"error": "Не удалось отправить письмо. Повторите позже."}, status=503)
            with serialized(identity):
                cache.set(key, (digest, time.time() + 600, 5), 600)
            return JsonResponse({"verificationRequired": True}, status=202)

        with serialized(identity):
            entry = cache.get(key)
            if entry:
                digest, expires, attempts = entry
                if expires > time.time() and secrets.compare_digest(digest, fingerprint(key + code)):
                    if cache.delete(key):
                        return None
                elif attempts > 1 and expires > time.time():
                    cache.set(key, (digest, expires, attempts - 1), 600)
                else:
                    cache.delete(key)
        return JsonResponse({"error": "Неверный или просроченный код."}, status=400)
    except (Unavailable, RedisError):
        return unavailable()
