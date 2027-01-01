"""Validate a whole model batch before changing any accepted table or key index."""
from decimal import DecimalException

import simplejson as json

from config_parser.injections import email_column, email_matches
from config_parser.validator import fits_bounds, matches_type


def _distinct_fields(pairs):
    result = {}
    for name, value in pairs:
        if name in result:
            raise ValueError(f"Повтор поля {name!r}")
        result[name] = value
    return result


def fits_constraints(value, rules):
    return fits_bounds(value, rules) and (
        "allowed_values" not in rules or value in rules["allowed_values"]
    )


def parse_response(content):
    try:
        return json.loads(content, use_decimal=True, allow_nan=False, object_pairs_hook=_distinct_fields)
    except (ValueError, DecimalException, RecursionError) as exc:
        raise ValueError(f"Некорректный JSON: {exc}") from exc


def _unique_email(value, col, used, pending, position):
    """Keep the original domain and make the address distinct within the schema."""
    rules = col.get("constraints", {})
    if not email_matches(value) or "allowed_values" in rules or "references" in col:
        return None
    local, domain = value.split("@")
    room = min(64, rules.get("max_length", 255) - len(domain) - 1)
    for n in range(position, position + len(used) + len(pending) + 1):
        suffix = str(n)
        if room < len(suffix):
            return None
        candidate = local[:room-len(suffix)] + suffix + "@" + domain
        if (candidate not in used and candidate not in pending and
                email_matches(candidate) and fits_constraints(candidate, rules)):
            return candidate
    return None


def validate_batch(content, columns, count, offset, used, foreign_keys, *, source_urls=None):
    payload = parse_response(content)
    if not isinstance(payload, dict) or set(payload) != {"rows"} or not isinstance(payload["rows"], list):
        raise ValueError('Ожидается объект {"rows": [...]}')
    rows = payload["rows"]
    if len(rows) != count:
        raise ValueError(f"rows: получено {len(rows)}, требуется {count}")
    batch_keys = {name: set() for name in used}
    for i, row in enumerate(rows):
        path = f"rows[{i}]"
        if not isinstance(row, dict):
            raise ValueError(f"{path}: ожидается объект")
        if row.keys() != columns.keys():
            raise ValueError(f"{path}: пропущены {sorted(columns.keys()-row.keys())}, лишние {sorted(row.keys()-columns.keys())}")
        for name, col in columns.items():
            value = row[name]
            field = f"{path}.{name}"
            if (source_urls is not None and isinstance(value, str)
                    and value.strip().lower().startswith(("https://","http://"))
                    and value.strip().split("#")[0].rstrip("/") not in source_urls):
                if not col["nullable"]:
                    raise ValueError(f"{field}: укажите ссылку из результатов поиска")
                row[name] = value = None
            strategy = col.get("generation", {})
            sequence = strategy.get("strategy") == "sequence"
            if value is None and col["nullable"] and not sequence:
                continue
            if not matches_type(value, col["type"]):
                raise ValueError(f"{field}: ожидается {col['type']}, получено {value!r}")
            if col.get("errors", {}).get("percent") and email_column(col) and not email_matches(value):
                raise ValueError(f"{field}: ожидается email вида user@example.com")
            rules = col.get("constraints", {})
            if not fits_constraints(value, rules):
                raise ValueError(f"{field}: {value!r} нарушает {rules}")
            if sequence and value != strategy["start"] + offset + i:
                raise ValueError(f"{field}: по sequence ожидается {strategy['start'] + offset + i}")
            if name in foreign_keys and value not in foreign_keys[name]:
                raise ValueError(f"{field}: внешний ключ {value!r} отсутствует в {col['references']}")
            if name in used:
                if value in used[name] or value in batch_keys[name]:
                    replacement = None
                    if col["type"] == "string" and (email_column(col) or "mail" in name.lower()):
                        replacement = _unique_email(value, col, used[name], batch_keys[name], offset + i + 1)
                    if replacement is None:
                        raise ValueError(f"{field}: повтор уникального значения {value!r}")
                    row[name] = value = replacement
                batch_keys[name].add(value)
    return rows, batch_keys


def _check_replacement(value, original, col, field, index):
    if value == original:
        raise ValueError(f"{field}: значение осталось прежним")
    if value is None:
        if col["nullable"]:
            raise ValueError(f"{field}: null уже разрешён")
        return
    kind = col["type"]
    if type(value) is int and kind in ("integer", "boolean") and not -(2**63) <= value < 2**63:
        raise ValueError(f"{field}: вне диапазона SQLite INTEGER")
    if not matches_type(value, kind):
        if kind in ("date", "datetime") and isinstance(value, str):
            return
        if kind == "boolean" and type(value) is int and value not in (0, 1):
            return
        if kind in ("integer", "decimal") and isinstance(value, str):
            # Reject numeric strings: SQLite affinity can turn them back into valid numbers.
            try:
                float(value)
            except ValueError:
                return
        raise ValueError(f"{field}: недопустимая замена для {kind}")
    if email_column(col):
        if email_matches(value):
            raise ValueError(f"{field}: адрес всё ещё имеет правильный формат")
        return
    rules = col.get("constraints", {})
    strategy = col.get("generation", {})
    if not fits_constraints(value, rules):
        return
    if strategy.get("strategy") == "sequence" and value != strategy["start"] + index:
        return
    if rules or kind in ("date", "datetime", "boolean"):
        raise ValueError(f"{field}: требуется нарушение правила, получено {value!r} при {rules}")
    # No formal rule for free text or unbounded numbers. Only a change is verifiable.


def validate_edits(content, task, used):
    payload = parse_response(content)
    if not isinstance(payload, dict) or set(payload) != {"edits"} or not isinstance(payload["edits"], list):
        raise ValueError('Ожидается объект {"edits": [...]}')
    expected = {(t["index"], key): t["row"][key] for t in task["targets"] for key in t["columns"]}
    edits = {}
    new_keys = {key: set() for key in used}
    for edit in payload["edits"]:
        if not isinstance(edit, dict) or set(edit) != {"index", "column", "value"}:
            raise ValueError("Для каждой замены нужны index, column и value")
        index, key, value = edit["index"], edit["column"], edit["value"]
        if type(index) is not int or not isinstance(key, str) or (index, key) not in expected:
            raise ValueError(f"Незапрошенная или повторная замена {index!r}, {key!r}")
        original = expected.pop((index, key))
        field = f"rows[{index}].{key}"
        col = task["definition"]["columns"][key]
        _check_replacement(value, original, col, field, index)
        if key in used and value is not None:
            if value in used[key] or value in new_keys[key]:
                raise ValueError(f"{field}: повтор уникального значения {value!r}")
            new_keys[key].add(value)
        edits[index, key] = value
    if expected:
        raise ValueError(f"Пропущены замены {list(expected)}")
    return edits
