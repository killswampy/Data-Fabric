from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory

from django.http import HttpResponse, JsonResponse
from django.middleware.csrf import get_token
from django.views.decorators.http import require_http_methods

from config_parser import ConfigError
from generation.budget import QuotaExceeded
from core.api import Busy, Unavailable, generation_slot, unavailable
from .schema_input import YAML_KB, checked_schema
from .exceptions import ProviderError
from .sqlite_export import generate_sqlite


@require_http_methods(["GET", "POST"])
def generate(request):
    if request.method == "GET":
        return JsonResponse({"csrfToken": get_token(request)})
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Требуется вход в систему"}, status=401)
    source = request.FILES.get("file")
    if source is None:
        return JsonResponse({"error": "Загрузите YAML в поле file"}, status=400)
    try:
        if source.size > YAML_KB * 1024:
            raise ConfigError(f"Размер YAML не должен превышать {YAML_KB} КБ")
        source = source.read().decode("utf-8-sig")
        checked_schema(source)
        with generation_slot(request.user.pk), TemporaryDirectory() as directory:
            output = Path(directory) / "dataset.sqlite3"
            generate_sqlite(source, output)
            response = HttpResponse(output.read_bytes(), content_type="application/vnd.sqlite3")
    except QuotaExceeded as exc:
        return JsonResponse({"error": str(exc)}, status=429)
    except Unavailable:
        return unavailable()
    except Busy:
        return JsonResponse({"error": "Генерация уже выполняется или все места заняты."}, status=429)
    except (ConfigError, UnicodeDecodeError) as exc:
        return JsonResponse({"error": str(exc)}, status=400)
    except (ProviderError, sqlite3.DataError, sqlite3.IntegrityError, OverflowError) as exc:
        return JsonResponse({"error": str(exc)}, status=502)
    response["Content-Disposition"] = 'attachment; filename="dataset.sqlite3"'
    return response
