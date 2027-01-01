"""Проверка правил YAML v1 и нормализация флагов колонок."""
from datetime import date, datetime
from decimal import Decimal
from graphlib import CycleError, TopologicalSorter
import re


class ConfigError(ValueError):
    """Ошибка YAML или нарушение контракта, с местом ошибки в сообщении."""


def _object(value, path, required=(), optional=()):
    if not isinstance(value, dict):
        raise ConfigError(f"{path}: ожидается объект")
    for key in required:
        if key not in value:
            raise ConfigError(f"{path}.{key}: отсутствует обязательное поле")
    for key in value:
        if key not in required and key not in optional:
            raise ConfigError(f"{path}.{key}: неизвестный параметр")
    if "description" in value and not isinstance(value["description"], str):
        raise ConfigError(f"{path}.description: ожидается строка")


def _definitions(value, path):
    if not isinstance(value, dict) or not value:
        raise ConfigError(f"{path}: ожидается непустой объект")
    return value.items()


def matches_type(value, kind):
    if kind == "integer":
        return type(value) is int
    if kind == "decimal":
        return type(value) is int or isinstance(value, Decimal) and value.is_finite()
    if kind == "boolean":
        return type(value) is bool
    if not isinstance(value, str):
        return False
    if kind == "string":
        return True
    try:
        if kind == "date":
            return bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", value)) and bool(date.fromisoformat(value))
        if not re.match(r"^\d{4}-\d{2}-\d{2}[Tt ]\d{2}:\d{2}", value):
            return False
        iso_value = value[:-1] + "+00:00" if value.endswith("Z") else value
        timestamp = datetime.fromisoformat(iso_value)
        return timestamp.utcoffset() is not None
    except ValueError:
        return False


def fits_bounds(value, rules):
    for low, high, measured in (("min", "max", value), ("min_length", "max_length", len(value) if isinstance(value, str) else 0)):
        if low in rules and measured < rules[low] or high in rules and measured > rules[high]:
            return False
    if "decimal_places" in rules:
        digits = Decimal(value).as_tuple()
        places = -digits.exponent
        for digit in reversed(digits.digits):
            if digit:
                break
            places -= 1
        return value == 0 or places <= rules["decimal_places"]
    return True


def _constraints(kind, rules, path):
    _object(rules, path, optional=("min", "max", "min_length", "max_length", "decimal_places", "allowed_values"))
    for key, value in rules.items():
        if key == "allowed_values":
            continue
        if key in ("min", "max"):
            valid = kind in ("integer", "decimal") and matches_type(value, kind)
        else:
            expected = "decimal" if key == "decimal_places" else "string"
            valid = kind == expected and type(value) is int and value >= 0
        if not valid:
            raise ConfigError(f"{path}.{key}: недопустимое ограничение для {kind}")
    for low, high in (("min", "max"), ("min_length", "max_length")):
        if low in rules and high in rules and rules[low] > rules[high]:
            raise ConfigError(f"{path}.{low}: превышает {high}")
    if "allowed_values" in rules:
        values = rules["allowed_values"]
        if not isinstance(values, list) or not values:
            raise ConfigError(f"{path}.allowed_values: ожидается непустой список")
        for index, value in enumerate(values):
            if not matches_type(value, kind) or not fits_bounds(value, rules):
                raise ConfigError(f"{path}.allowed_values[{index}]: значение нарушает тип или ограничения")


def _generation(spec, kind, rules, rows, path):
    _object(spec, path, ("strategy",), ("start", "kind"))
    if spec["strategy"] == "semantic" and kind == "string":
        _object(spec, path, ("strategy", "kind"))
        if spec["kind"] not in ("internet.email", "person.full_name"):
            raise ConfigError(f"{path}.kind: неизвестная категория")
    elif spec["strategy"] == "sequence" and kind == "integer":
        _object(spec, path, ("strategy", "start"))
        start = spec["start"]
        if type(start) is not int:
            raise ConfigError(f"{path}.start: ожидается целое число")
        end = start + rows - 1
        if not fits_bounds(start, rules) or not fits_bounds(end, rules):
            raise ConfigError(f"{path}: последовательность выходит за границы")
        if "allowed_values" in rules:
            available = {v for v in rules["allowed_values"] if start <= v <= end}
            if len(available) < rows:
                raise ConfigError(f"{path}: последовательность выходит за allowed_values")
    else:
        raise ConfigError(f"{path}.strategy: неподдерживаемая стратегия для {kind}")


def _column(col, rows, path):
    flags = ("nullable", "unique", "primary_key")
    _object(col, path, ("type",), (*flags, "description", "references", "constraints", "generation", "errors"))
    kind = col["type"]
    if kind not in ("integer", "decimal", "boolean", "string", "date", "datetime"):
        raise ConfigError(f"{path}.type: неизвестный тип")
    for key in flags:
        if key in col and type(col[key]) is not bool:
            raise ConfigError(f"{path}.{key}: ожидается true или false")
    if col.get("primary_key") and (col.get("nullable") or col.get("unique") is False):
        raise ConfigError(f"{path}.primary_key: требуется уникальный непустой ключ")
    for key in flags:
        col.setdefault(key, bool(key == "unique" and col.get("primary_key")))
    rules = col.get("constraints", {})
    _constraints(kind, rules, path + ".constraints")
    if "generation" in col:
        _generation(col["generation"], kind, rules, rows, path + ".generation")
    if "references" in col:
        ref = col["references"]
        _object(ref, path + ".references", ("table", "column"))
        if not all(isinstance(v, str) and v.strip() for v in ref.values()) or "generation" in col:
            raise ConfigError(f"{path}.references: нужны имена таблицы и колонки без собственной generation")
    if "errors" in col:
        _object(col["errors"], path + ".errors", ("percent",))
        percent = col["errors"]["percent"]
        if not matches_type(percent, "decimal") or not 0 <= percent <= 100:
            raise ConfigError(f"{path}.errors.percent: ожидается число от 0 до 100")
        if percent and (col["primary_key"] or "references" in col):
            raise ConfigError(f"{path}.errors: нельзя менять первичный или внешний ключ")
    _check_capacity(kind, rules, rows if col["unique"] else 1, col["nullable"], path + ".constraints")


def _check_capacity(kind, rules, needed, nullable, path):
    if nullable:
        return
    capacity = None
    if "allowed_values" in rules:
        capacity = len(set(rules["allowed_values"]))
    elif kind == "boolean":
        capacity = 2
    elif kind == "string" and rules.get("max_length") == 0:
        capacity = 1
    elif kind == "integer" and "min" in rules and "max" in rules:
        capacity = rules["max"] - rules["min"] + 1
    elif kind == "decimal" and "min" in rules and "max" in rules:
        low, high = Decimal(rules["min"]), Decimal(rules["max"])
        if low == high:
            capacity = int(fits_bounds(low, rules))
        elif "decimal_places" in rules:
            # Точный подсчёт узлов десятичной сетки без округления Decimal.
            places = rules["decimal_places"]
            precision = max(0, -low.as_tuple().exponent, -high.as_tuple().exponent)
            scale = 10 ** min(places, precision + len(str(needed)))
            lo, ld = low.as_integer_ratio()
            hi, hd = high.as_integer_ratio()
            capacity = hi * scale // hd + (-lo * scale // ld) + 1
    if capacity is not None and capacity < needed:
        raise ConfigError(f"{path}: недостаточно допустимых значений")


def _references(tables):
    dependencies = {name: set() for name in tables}
    for name, table in tables.items():
        for key, col in table["columns"].items():
            if "references" not in col:
                continue
            ref = col["references"]
            path = f"tables.{name}.columns.{key}.references"
            target = tables.get(ref["table"], {})
            other = target.get("columns", {}).get(ref["column"])
            if other is None:
                raise ConfigError(f"{path}: целевая колонка не существует")
            if other.get("errors", {}).get("percent"):
                raise ConfigError(f"{path}: нельзя вносить ошибки в цель ссылки")
            if other["type"] != col["type"] or other["nullable"] or not other["unique"]:
                raise ConfigError(f"{path}: требуется уникальная непустая колонка того же типа")
            if col["unique"] and not col["nullable"] and table["rows"] > target["rows"]:
                raise ConfigError(f"{path}: недостаточно строк в целевой таблице")
            dependencies[name].add(ref["table"])
    try:
        order = list(TopologicalSorter(dependencies).static_order())
    except CycleError as exc:
        raise ConfigError("tables: цикл ссылок " + " → ".join(exc.args[1])) from exc


    # Наследуем ограничения цели в порядке зависимостей, в том числе через цепочки ссылок.
    domains = {}
    for name in order:
        table = tables[name]
        for key, col in table["columns"].items():
            rules = dict(col.get("constraints", {}))
            if col.get("generation", {}).get("strategy") == "sequence":
                rules["min"] = col["generation"]["start"]
                rules["max"] = rules["min"] + table["rows"] - 1
            if "references" in col:
                ref = col["references"]
                target = domains[ref["table"], ref["column"]]
                for bound, combine in (("min", max), ("max", min), ("min_length", max),
                                       ("max_length", min), ("decimal_places", min)):
                    if bound in target:
                        rules[bound] = combine(rules.get(bound, target[bound]), target[bound])
                if "allowed_values" in target or "allowed_values" in rules:
                    values = set(rules.get("allowed_values", target.get("allowed_values", [])))
                    if "allowed_values" in target:
                        values.intersection_update(target["allowed_values"])
                    rules["allowed_values"] = [v for v in values if fits_bounds(v, rules)]
                path = f"tables.{name}.columns.{key}.references"
                for low, high in (("min", "max"), ("min_length", "max_length")):
                    if low in rules and high in rules and rules[low] > rules[high] and not col["nullable"]:
                        raise ConfigError(f"{path}: диапазоны не пересекаются")
                needed = table["rows"] if col["unique"] else 1
                _check_capacity(col["type"], rules, needed, col["nullable"], path)
            domains[name, key] = rules


def validate_config(config):
    """Проверить структуру после загрузки YAML и заполнить флаги на месте."""
    _object(config, "$", ("version", "tables"), ("description", "error_seed", "mcp"))
    if "mcp" in config and type(config["mcp"]) is not bool:
        raise ConfigError("mcp: ожидается true или false")
    if "error_seed" in config and type(config["error_seed"]) is not int:
        raise ConfigError("error_seed: ожидается целое число")
    if type(config["version"]) is not int or config["version"] != 1:
        raise ConfigError("version: поддерживается только число 1")
    tables = config["tables"]
    for name, table in _definitions(tables, "tables"):
        path = f"tables.{name}"
        _object(table, path, ("rows", "columns"), ("description",))
        rows = table["rows"]
        if type(rows) is not int or rows < 1:
            raise ConfigError(f"{path}.rows: ожидается положительное целое число")
        primaries = 0
        for key, col in _definitions(table["columns"], path + ".columns"):
            _column(col, rows, f"{path}.columns.{key}")
            primaries += col["primary_key"]
        if primaries > 1:
            raise ConfigError(f"{path}.columns: допускается один первичный ключ")
    _references(tables)
    return config
