"""Shared input limits for synchronous and queued HTTP generation."""
from config_parser import ConfigError, parse_config
from .sqlite_export import validate_tables


def checked_schema(source):
    if not isinstance(source, str) or not source.strip() or len(source.encode("utf-8")) > 256 * 1024:
        raise ConfigError("Нужен непустой YAML до 256 КБ")
    config = parse_config(source)
    tables = config["tables"]
    if (len(tables) > 40 or sum(t["rows"] for t in tables.values()) > 5000 or
            sum(t["rows"] * len(t["columns"]) for t in tables.values()) > 50000):
        raise ConfigError("За запуск разрешено до 40 таблиц, 5000 строк и 50000 ячеек")
    validate_tables(tables)
    return config
