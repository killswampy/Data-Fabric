"""Преобразование метаданных таблиц в YAML без подключения к исходной БД."""
import json
import re

import yaml

from config_parser import ConfigError


POSTGRES_TYPES = {
    "smallint": "integer", "integer": "integer", "bigint": "integer",
    "numeric": "decimal", "decimal": "decimal", "double precision": "decimal", "real": "decimal",
    "character varying": "string", "character": "string", "text": "string", "uuid": "string",
    "boolean": "boolean", "date": "date", "timestamp without time zone": "datetime",
    "timestamp with time zone": "datetime",
}


SQLITE_TYPES = {
    **POSTGRES_TYPES, "int": "integer", "tinyint": "integer", "mediumint": "integer",
    "int2": "integer", "int8": "integer", "varchar": "string", "nvarchar": "string",
    "char": "string", "clob": "string", "bool": "boolean", "datetime": "datetime",
    "timestamp": "datetime", "float": "decimal", "double": "decimal",
}


def _decode(value):
    if not isinstance(value, str):
        return value
    try:
        return json.loads(value)
    except (ValueError, RecursionError):
        raise ConfigError("Вставьте JSON из результата SQL-запроса")


def import_schema(metadata, engine):
    types = SQLITE_TYPES if engine == "sqlite" else POSTGRES_TYPES
    metadata = _decode(metadata)
    if isinstance(metadata, list) and len(metadata) == 1:
        row = metadata[0]
        if isinstance(row, dict) and set(row) == {"schema"}:
            metadata = _decode(row["schema"])
    elif isinstance(metadata, dict) and set(metadata) == {"schema"}:
        metadata = _decode(metadata["schema"])
    if not isinstance(metadata, list) or not metadata or len(metadata) > 1000:
        raise ConfigError("Ожидается от 1 до 1000 колонок")
    tables = {}
    names = {}
    for item in metadata:
        if not isinstance(item, dict) or not all(isinstance(item.get(k), str) and item[k].strip()
                                                for k in ("schema", "table", "column", "type")):
            raise ConfigError("Для каждой колонки нужны schema, table, column, type")
        name, key = item["table"], item["column"]
        if names.setdefault(name, item["schema"]) != item["schema"]:
            raise ConfigError(f"Таблица {name} встречается в разных схемах. Выберите одну схему.")
        columns = tables.setdefault(name, {"rows": 10, "columns": {}})["columns"]
        if key in columns:
            raise ConfigError(f"Повтор {name}.{key}")
        declared = item["type"].strip().lower()
        if engine == "sqlite":
            declared = re.sub(r"\s*\(\s*\d+\s*(?:,\s*\d+\s*)?\)$", "", declared)
        kind = types.get(declared)
        if not kind:
            raise ConfigError(f"{name}.{key}: неподдерживаемый тип {item['type']}")
        for flag in ("nullable", "primary_key", "unique", "composite"):
            # PostgreSQL bool_or returns NULL when a column has no constraints.
            if engine == "postgres" and flag != "nullable" and item.get(flag) is None:
                continue
            if flag in item and type(item[flag]) is not bool:
                raise ConfigError(f"{name}.{key}.{flag}: ожидается true или false")
        col = columns[key] = {"type": kind, "nullable": item.get("nullable", False)}
        if item.get("composite"):
            raise ConfigError(f"{name}.{key}: составные ключи пока не поддерживаются")
        if item.get("primary_key"):
            col.update(primary_key=True, nullable=False)
        elif item.get("unique"):
            col["unique"] = True
        if item.get("references") is not None:
            ref = item["references"]
            if not isinstance(ref, dict) or not all(isinstance(ref.get(k), str) for k in ("table", "column")):
                raise ConfigError(f"{name}.{key}: неверная ссылка")
            col["references"] = {"table": ref.get("table"), "column": ref.get("column")}
        elif col.get("primary_key") and kind == "integer":
            col["generation"] = {"strategy": "sequence", "start": 1}
        if kind == "string" and item.get("max_length") is not None:
            col["constraints"] = {"max_length": item["max_length"]}
        if declared == "uuid":
            col["description"] = "UUID"
    for item in metadata:
        ref = item.get("references")
        if ref and ref.get("schema") and names.get(ref.get("table")) != ref["schema"]:
            raise ConfigError("Целевая таблица внешнего ключа отсутствует в выбранной схеме")
    return yaml.safe_dump({"version": 1, "tables": tables}, allow_unicode=True, sort_keys=False)
