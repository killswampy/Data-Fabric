from decimal import Decimal, InvalidOperation

import simplejson as json

from config_parser import ConfigError, parse_config
from config_parser.injections import email_column, email_matches
from config_parser.validator import matches_type
from generation.validation import fits_constraints


def change_cell(item, patch):
    tables = parse_config(item.schema)["tables"]
    data = json.loads(item.data, use_decimal=True)
    table, index, key = (patch.get(k) for k in ("table", "row", "column"))
    if (not isinstance(table, str) or table not in tables or not isinstance(key, str)
            or key not in tables[table]["columns"] or type(index) is not int
            or not 0 <= index < len(data[table]) or "value" not in patch):
        raise ConfigError("Укажите ячейку и новое значение.")
    if item.source and key in ("source_url", "synthetic_fields"):
        raise ConfigError("Информация об источнике защищена от изменений.")
    rows = data[table]
    old = rows[index][key]
    col = tables[table]["columns"][key]
    kind = col["type"]
    value = patch["value"]
    if value is None:
        if not col["nullable"]:
            raise ConfigError("Поле обязательно.")
    else:
        if not isinstance(value, str) or len(value) > 32768 or "\0" in value:
            raise ConfigError("Недопустимое значение.")
        try:
            if kind == "integer":
                value = int(value)
                if not -(2**63) <= value < 2**63:
                    raise ValueError
            elif kind == "decimal":
                value = Decimal(value)
                if not value.is_finite() or abs(value.as_tuple().exponent) > 1000:
                    raise ValueError
            elif kind == "boolean":
                value = {"true": True, "false": False, "1": True, "0": False}[value.lower()]
        except (ValueError, KeyError, InvalidOperation):
            raise ConfigError(f"Ожидается {kind}")
        if (not matches_type(value, kind) or not fits_constraints(value, col.get("constraints", {}))
                or (email_column(col) and not email_matches(value))):
            raise ConfigError(f"Проверьте тип {kind} и ограничения поля.")
        if col["unique"] and any(i != index and r[key] == value for i, r in enumerate(rows)):
            raise ConfigError("Это значение уже используется.")
        ref = col.get("references")
        if ref and not any(r[ref["column"]] == value for r in data[ref["table"]]):
            raise ConfigError("Нет связанной записи.")
    if old != value and old is not None:
        for name, spec in tables.items():
            for field, column in spec["columns"].items():
                ref = column.get("references")
                if (ref and ref["table"] == table and ref["column"] == key
                        and any(row[field] == old for row in data[name])):
                    raise ConfigError(f"На значение ссылается {name}.{field}.")
    rows[index][key] = value
    return json.dumps(data, ensure_ascii=False, allow_nan=False)
