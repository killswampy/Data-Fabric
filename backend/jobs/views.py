import sqlite3

import simplejson as json
from django.http import JsonResponse

from config_parser import ConfigError
from core.api import api, generation_slot
from export.services import download
from generation.services import generate_dataset
from generation.deepseek import ProviderError
from .models import Dataset
from .schema_import import import_schema
from .schemas import checked_schema, from_text


def _summary(record):
    return {"id": str(record.pk), "title": record.title, "created": record.created,
            "bookmarked": record.bookmarked, "archived": record.archived,
            "generated": record.data is not None}


def _detail(record, status=200):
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
    data = None
    if generate:
        with generation_slot(request.user.pk):
            result = generate_dataset(config)
            if not result.success:
                raise ProviderError(result.errors[0])
            data = json.dumps(result.tables, ensure_ascii=False, allow_nan=False)
    record = Dataset.objects.create(owner=request.user, schema=source, data=data,
                                    title=", ".join(config["tables"])[:180])
    return _detail(record, 201)


@api("POST")
def schemas(request):
    return _save(request, False)


@api("POST")
def convert(request, kind):
    if kind in ("postgres", "sqlite"):
        source = import_schema(request.payload.get("metadata"), kind)
    elif kind == "from-text":
        with generation_slot(request.user.pk):
            source = from_text(request.payload.get("text"))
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
    filters = {"history": {"archived": False}, "bookmarks": {"bookmarked": True, "archived": False},
               "archive": {"archived": True}}
    if section not in filters:
        raise ConfigError("Неизвестный раздел")
    records = Dataset.objects.filter(owner=request.user, **filters[section]).values(
        "id", "title", "created", "bookmarked", "archived"
    )
    return JsonResponse({"items": list(records)})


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
        return download(record, request.GET.get("format", "sqlite"))
    except (sqlite3.Error, OverflowError):
        return JsonResponse({"error": "Не удалось записать данные в SQLite"}, status=422)
