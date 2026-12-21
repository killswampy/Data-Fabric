"""Build a standalone SQLite download using the validated YAML schema."""
from contextlib import closing
from decimal import Decimal
from pathlib import Path
import os
import sqlite3
from tempfile import TemporaryDirectory

from config_parser import ConfigError, parse_config
from .exceptions import ProviderError
from .services import generate_dataset


SQL_TYPES = {"integer": "INTEGER", "boolean": "INTEGER", "decimal": "TEXT",
             "string": "TEXT", "date": "TEXT", "datetime": "TEXT"}


def _identifier(name):
    if "\0" in name:
        raise ConfigError("SQLite: имя таблицы или колонки содержит нулевой символ")
    return '"' + name.replace('"', '""') + '"'


def _schema(db, tables, data=None):
    for name, table in tables.items():
        fields = []
        for key, col in table["columns"].items():
            field = f"{_identifier(key)} {SQL_TYPES[col['type']]}"
            inject_null = (data is not None and col.get("errors", {}).get("percent")
                           and any(row[key] is None for row in data[name]))
            if not col["nullable"] and not inject_null:
                field += " NOT NULL"
            if col["primary_key"]:
                field += " PRIMARY KEY"
            elif col["unique"]:
                field += " UNIQUE"
            if "references" in col:
                ref = col["references"]
                field += f" REFERENCES {_identifier(ref['table'])}({_identifier(ref['column'])})"
            fields.append(field)
        db.execute(f"CREATE TABLE {_identifier(name)} ({', '.join(fields)})")


def _value(value, kind):
    if value is not None and kind == "decimal" and not isinstance(value, str):
        # Equal decimal keys must have identical text, including 1, 1.0 and 1.00.
        number = Decimal(value)
        if not number:
            return "0"
        sign, digits, exponent = number.as_tuple()
        digits = list(digits)
        while digits[-1] == 0:
            digits.pop()
            exponent += 1
        return str(Decimal((sign, digits, exponent)))
    return value


def validate_tables(tables):
    with closing(sqlite3.connect(":memory:")) as check:
        try:
            _schema(check, tables)
        except sqlite3.Error as exc:
            raise ConfigError(f"Некорректная схема SQLite: {exc}") from exc


def generate_sqlite(source, destination):
    """Create a new database. Refuse existing paths and clean up failed exports."""
    config = parse_config(source)
    path = Path(destination)
    if path.exists():
        raise FileExistsError(f"Файл уже существует: {path}")
    # Reject invalid identifiers and collisions before spending any provider tokens.
    validate_tables(config["tables"])
    with TemporaryDirectory(dir=path.parent) as directory:
        staged = Path(directory) / "dataset.sqlite3"
        result = generate_dataset(config)
        if not result.success:
            raise ProviderError("; ".join(result.errors))
        with closing(sqlite3.connect(staged)) as db, db:
            db.execute("PRAGMA foreign_keys=ON")
            write_tables(db, config, result.tables)
        # Publish only a closed, committed database, without overwriting concurrent exports.
        os.link(staged, path)


def write_tables(db, config, tables):
    _schema(db, config["tables"], tables)
    for name, rows in tables.items():
        columns = config["tables"][name]["columns"]
        placeholders = ", ".join("?" for _ in columns)
        values = (tuple(_value(row[key], col["type"]) for key, col in columns.items()) for row in rows)
        db.executemany(f"INSERT INTO {_identifier(name)} VALUES ({placeholders})", values)
