from functools import lru_cache
import sqlite3
import yaml

import simplejson as json
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET
from django.conf import settings
from django.db import IntegrityError, transaction
from kombu.exceptions import OperationalError
from redis import RedisError
from core.limits import Unavailable
from django.utils import timezone
from .tasks import ACTIVE, expire_stale, generate as enqueue

from config_parser import ConfigError, parse_config
from core.api import api, generation_slot
from core.limits import limited
from .schemas import propose, selected_yaml
from generation.budget import track_usage
from export.services import download
from generation.services import generate_dataset, table_order
from generation.exceptions import ProviderError
from generation.budget import QuotaExceeded
from users.models import TokenBudget
from .models import Dataset
from .schema_import import import_schema
from generation.schema_input import checked_schema, schema_limits


def _available():
    worker = getattr(settings, "GENERATION_WORKER", None)
    return bool(settings.REDIS_URL) and (worker is None or worker.poll() is None)


def _summary(record):
    return {"can_resume": record.state in ("failed", "cancelled") and bool(record.checkpoint),
            "revision": record.revision, "tokens": record.tokens, "table_count": record.table_count, "id": str(record.pk), "title": record.title, "created": record.created,
            "bookmarked": record.bookmarked, "archived": record.archived,
            "generated": record.data is not None, "state": "complete" if record.data is not None else record.state,
            "site_count": record.site_count,
            "phase": record.phase if record.state == "running" else "",
            "elapsed": max(0, int((timezone.now() - record.created).total_seconds())),
            "ahead": Dataset.objects.filter(state="queued", created__lt=record.created).count()
                     if record.state == "queued" else 0,
            "available": _available(),
            "done": record.done, "total": record.total, "error": record.error}


def _hide_legacy_metadata(record):
    # Filter old imports in memory only, preserving the original on disk.
    if not record.source or not record.data or "source_url:" not in record.schema:
        return
    schema = yaml.safe_load(record.schema)
    data = json.loads(record.data, use_decimal=True)
    for name, table in schema["tables"].items():
        for key in ("source_url", "synthetic_fields"):
            table["columns"].pop(key, None)
            for row in data[name]:
                row.pop(key, None)
    record.schema = yaml.safe_dump(schema, allow_unicode=True, sort_keys=False)
    record.data = json.dumps(data, ensure_ascii=False)


def _detail(record, status=200):
    _hide_legacy_metadata(record)
    body = _summary(record)
    body["yaml"] = record.schema
    body["tables"] = {}
    if record.data is not None:
        data = json.loads(record.data, use_decimal=True)
        for key, rows in data.items():
            columns = list(rows[0])
            # Preserve decimals and large identifiers exactly in the JS preview.
            body["tables"][key] = {
                "columns": columns,
                "rows": [[str(row[col]) if row[col] is not None else None for col in columns] for row in rows],
            }
    return JsonResponse(body, status=status)


def _save(request, generate):
    source = request.payload.get("yaml")
    config = checked_schema(source)
    title = request.payload.get("title")
    if not isinstance(title, str) or not title.strip():
        title = ", ".join(config["tables"])
    meta = dict(title=title.strip()[:180], table_count=len(config["tables"]),
                total=sum(t["rows"] for t in config["tables"].values()))
    if generate:
        budget, _ = TokenBudget.objects.get_or_create(user=request.user)
        if budget.used >= budget.effective_limit():
            raise QuotaExceeded("Лимит токенов исчерпан. Обратитесь к администратору.")
    if generate and request.payload.get("background") is True:
        if not _available():
            return JsonResponse({"error": "Фоновая генерация недоступна. Перезапустите serve.py с Redis."}, status=503)
        expire_stale()
        try:
            with transaction.atomic():
                item = Dataset.objects.create(owner=request.user, schema=source, state="queued",
                    **meta)
        except IntegrityError:
            current = Dataset.objects.filter(owner=request.user, state__in=ACTIVE).first()
            if current:
                return JsonResponse({"item": _summary(current), "error": "У вас уже есть активное задание."}, status=429)
            raise
        try:
            enqueue.delay(str(item.pk))
        except (OperationalError, RedisError, OSError) as exc:
            Dataset.objects.filter(pk=item.pk, state="queued").update(
                state="failed", error="Очередь недоступна.")
            raise Unavailable from exc
        return JsonResponse(_summary(item), status=202)
    data = None
    usage = {"tokens": 0}
    if generate:
        with generation_slot(request.user.pk), track_usage() as usage:
            result = generate_dataset(config)
            if not result.success:
                raise ProviderError(result.errors[0])
            data = json.dumps(result.tables, ensure_ascii=False, allow_nan=False)
    record = Dataset.objects.create(owner=request.user, schema=source, data=data, state="complete" if generate else "saved",
                                    **meta, **usage, byte_size=len((data or "").encode()))
    return _detail(record, 201)


@never_cache
@require_GET
def limits(request):
    return JsonResponse(schema_limits())


@api("POST")
def assist(request):
    if limited(f"schema-ai:{request.user.pk}", 5, 60):
        return JsonResponse({"error": "До 5 запросов в минуту. Попробуйте позже."}, status=429)
    with generation_slot(request.user.pk), track_usage() as usage:
        result = propose(request.payload.get("text"), request.payload.get("yaml", ""))
        return JsonResponse({**result, **usage})


@api("POST")
def select_changes(request):
    return JsonResponse({"yaml": selected_yaml(request.payload.get("yaml"), request.payload.get("operations"))})


@api("POST")
def draft(request, pk):
    # Incomplete YAML is valid draft content. Only validated schemas can run.
    source = request.payload.get("yaml")
    title = request.payload.get("title")
    rev = request.payload.get("revision")
    if (not isinstance(source, str) or not source.strip() or len(source.encode()) > 262144
            or not isinstance(title, str) or not 1 <= len(title.strip()) <= 180
            or type(rev) is not int or not 0 <= rev < 2147483647):
        raise ConfigError("Проверьте название и размер схемы (до 256 КБ).")
    fields = dict(schema=source, title=title.strip(), revision=rev + 1)
    if rev == 0:
        try:
            with transaction.atomic():
                Dataset.objects.create(pk=pk, owner=request.user, state="draft", **fields)
            return JsonResponse({"revision": 1}, status=201)
        except IntegrityError:
            pass
    elif Dataset.objects.filter(pk=pk, owner=request.user, state="draft", revision=rev).update(
            **fields, updated=timezone.now()):
        return JsonResponse({"revision": rev + 1})
    return JsonResponse({"error": "Версия изменилась. Сохраните копию через меню Файл."}, status=409)


@api("POST")
def schemas(request):
    return _save(request, False)


@api("POST")
def convert(request, kind):
    if kind in ("postgres", "sqlite"):
        source = import_schema(request.payload.get("metadata"), kind)
    elif kind == "validate":
        source = request.payload.get("yaml")
    else:
        return JsonResponse({"error": "Неизвестный источник"}, status=404)
    checked_schema(source)
    return JsonResponse({"yaml": source})


@api("GET", "POST")
def jobs(request):
    if request.method == "POST":
        return _save(request, True)
    section = request.GET.get("section", "history")
    if section == "active":
        expire_stale()
        item = Dataset.objects.filter(owner=request.user, state__in=ACTIVE).first()
        return JsonResponse({"item": _summary(item) if item else None, "available": _available()})
    expire_stale()
    filters = {"projects": {"state__in": ["draft", "saved"], "archived": False}, "history": {"archived": False}, "bookmarks": {"bookmarked": True, "archived": False},
               "archive": {"archived": True}}
    if section not in filters:
        raise ConfigError("Неизвестный раздел")
    records = Dataset.objects.filter(owner=request.user, **filters[section])
    scope = request.GET.get("scope")
    schema_states = ["draft", "saved"]
    if scope == "projects":
        records = records.filter(state__in=schema_states).order_by("-updated")
    elif scope == "history":
        records = records.exclude(state__in=schema_states)
    elif scope is not None:
        raise ConfigError("Неизвестный раздел")
    elif section == "history":
        records = records.exclude(state="draft")
    elif section == "projects":
        records = records.order_by("-updated")
    records = records.values("id", "title", "created", "updated", "bookmarked", "archived",
                             "state", "done", "total", "table_count", "byte_size", "tokens")
    if "limit" not in request.GET and "offset" not in request.GET:
        return JsonResponse({"items": list(records)})
    try:
        limit = int(request.GET.get("limit", "30"))
        offset = int(request.GET.get("offset", "0"))
    except ValueError:
        raise ConfigError("limit и offset должны быть целыми числами")
    if not 1 <= limit <= 100 or not 0 <= offset <= 2**31 - 1:
        raise ConfigError("Допустимы limit от 1 до 100 и offset от 0 до 2147483647")
    order = "-updated" if scope == "projects" else "-created"
    page = list(records.order_by(order, "-id")[offset:offset + limit + 1])
    return JsonResponse({"items": page[:limit], "has_more": len(page) > limit})


@api("GET", "PATCH", "DELETE")
def detail(request, pk):
    records = Dataset.objects.filter(pk=pk, owner=request.user)
    if request.method == "PATCH":
        changes = request.payload
        if not changes or changes.keys() - {"bookmarked", "archived"} or not all(type(v) is bool for v in changes.values()):
            raise ConfigError("Ожидаются флаги bookmarked или archived")
        records.update(**changes)
    record = records.first()
    if not record:
        return JsonResponse({"error": "Запись не найдена"}, status=404)
    if request.method == "DELETE":
        record.delete()
        return JsonResponse({"deleted": True})
    return _detail(record)


@api("GET")
def export(request, pk):
    record = Dataset.objects.filter(pk=pk, owner=request.user).first()
    if not record:
        return JsonResponse({"error": "Запись не найдена"}, status=404)
    try:
        _hide_legacy_metadata(record)
        return download(record, request.GET.get("format", "sqlite"))
    except (sqlite3.Error, OverflowError):
        return JsonResponse({"error": "Не удалось записать данные в SQLite"}, status=422)


@api("GET", "POST")
def progress(request, pk):
    if request.method == "POST" and request.payload.get("cancel") is not True:
        raise ConfigError("Ожидается cancel=true")
    return _progress(request.user, pk, cancel_requested=request.method == "POST")


@api("POST")
def cancel(request, pk):
    return _progress(request.user, pk, cancel_requested=True)


@lru_cache(maxsize=16)
def _table_plan(source):
    tables = parse_config(source)["tables"]
    return [(name, tables[name]["rows"]) for name in table_order(tables)]


def _progress(owner, pk, cancel_requested):
    records = Dataset.objects.filter(owner=owner, pk=pk)
    if cancel_requested:
        records.filter(state__in=ACTIVE).update(state="cancelled")
    item = records.defer("checkpoint").first()
    if item and item.state in ACTIVE:
        from datetime import timedelta
        if item.updated < timezone.now() - timedelta(minutes=30):
            expire_stale()
            item = records.first()
    if not item:
        return JsonResponse({"error": "Запись не найдена"}, status=404)
    body = _summary(item)
    try:
        body["plan"] = _table_plan(item.schema)
    except (ConfigError, ValueError):
        body["plan"] = []
    return JsonResponse(body)


@api("POST")
def resume(request, pk):
    records = Dataset.objects.filter(pk=pk, owner=request.user)
    item = records.first()
    if not item:
        return JsonResponse({"error": "Запись не найдена"}, status=404)
    if item.state not in ("failed", "cancelled") or not item.checkpoint or item.data is not None:
        raise ConfigError("Нет сохранённой порции для продолжения.")
    if not _available():
        raise Unavailable
    checked_schema(item.schema)
    try:
        with transaction.atomic():
            claimed = records.filter(state=item.state, revision=item.revision).update(
                state="queued", revision=item.revision + 1, error="", phase="", updated=timezone.now())
    except IntegrityError:
        claimed = False
    if not claimed:
        return JsonResponse({"error": "Уже есть активное задание."}, status=409)
    try:
        enqueue.delay(str(pk))
    except (OperationalError, RedisError, OSError) as exc:
        records.filter(state="queued", revision=item.revision + 1).update(
            state="failed", error="Очередь недоступна.")
        raise Unavailable from exc
    return JsonResponse(_summary(records.get()), status=202)


@api("PATCH")
def cell(request, pk):
    from .cells import change_cell
    records = Dataset.objects.filter(pk=pk, owner=request.user, data__isnull=False)
    item = records.first()
    if not item:
        return JsonResponse({"error": "Результат не найден"}, status=404)
    conflict = JsonResponse({"error": "Данные изменились. Откройте результат заново."}, status=409)
    if item.revision != request.payload.get("revision"):
        return conflict
    data = change_cell(item, request.payload)
    if not records.filter(revision=item.revision).update(
            data=data, byte_size=len(data.encode()), revision=item.revision + 1, updated=timezone.now()):
        return conflict
    item.data = data
    item.revision += 1
    return _detail(item)
