from functools import wraps
import json

from django.core.exceptions import RequestDataTooBig
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from config_parser import ConfigError
from generation.budget import QuotaExceeded
from generation.exceptions import ProviderError


from .limits import Busy, Unavailable, generation_slot, limited


def unavailable():
    return JsonResponse({"error": "Сервис временно недоступен. Повторите позже."}, status=503)


def api(*methods):
    def decorate(view):
        @never_cache
        @require_http_methods(methods)
        @wraps(view)
        def wrapped(request, *args, **kwargs):
            if not request.user.is_authenticated:
                return JsonResponse({"error": "Требуется вход в систему"}, status=401)
            try:
                request.payload = {}
                if request.method in ("POST", "PATCH"):
                    if request.content_type != "application/json":
                        return JsonResponse({"error": "Ожидается application/json"}, status=415)
                    try:
                        request.payload = json.loads(request.body)
                    except (ValueError, RecursionError):
                        raise ConfigError("Некорректный JSON")
                    if not isinstance(request.payload, dict):
                        raise ConfigError("Ожидается JSON-объект")
                return view(request, *args, **kwargs)
            except UnicodeError:
                return JsonResponse({"error": "Проверьте кодировку текста UTF-8"}, status=400)
            except ConfigError as exc:
                return JsonResponse({"error": str(exc)[:800]}, status=400)
            except RequestDataTooBig:
                return JsonResponse({"error": "Слишком большой запрос"}, status=413)
            except QuotaExceeded as exc:
                return JsonResponse({"error": str(exc)}, status=429)
            except Unavailable:
                return unavailable()
            except Busy:
                return JsonResponse({"error": "Генерация уже выполняется или все места заняты."}, status=429)
            except ProviderError as exc:
                return JsonResponse({"error": str(exc)[:500]}, status=502)
        return wrapped
    return decorate
