"""One limit policy for validation, generation, help and AI requests."""
from config_parser import ConfigError, parse_config
from .sqlite_export import validate_tables

YAML_KB = 256


def schema_limits():
    from users.models import TokenPolicy
    policy = TokenPolicy.objects.get_or_create(pk=1)[0]
    return dict(tables=policy.max_tables, rows=policy.max_rows, cells=policy.max_cells,
                table_rows=min(policy.max_table_rows or policy.max_rows, policy.max_rows),
                columns=policy.max_columns, prompt=policy.max_prompt, yaml_kb=YAML_KB)


def checked_schema(source, limits=None):
    if not isinstance(source, str) or not source.strip() or len(source.encode("utf-8")) > YAML_KB * 1024:
        raise ConfigError(f"Нужен непустой YAML до {YAML_KB} КБ")
    config = parse_config(source)
    tables = config["tables"]
    limits = limits or schema_limits()
    if (len(tables) > limits["tables"] or sum(t["rows"] for t in tables.values()) > limits["rows"] or
            sum(t["rows"] * len(t["columns"]) for t in tables.values()) > limits["cells"]):
        raise ConfigError(f"За запуск разрешено до {limits['tables']} таблиц, "
                          f"{limits['rows']} строк и {limits['cells']} ячеек")
    for name, table in tables.items():
        if table["rows"] > limits["table_rows"] or len(table["columns"]) > limits["columns"]:
            raise ConfigError(f"{name}: максимум {limits['table_rows']} строк и {limits['columns']} столбцов")
    validate_tables(tables)
    return config
