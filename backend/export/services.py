"""Generate downloads from the exact stored snapshot, without another model request."""
from contextlib import closing
import csv
from io import BytesIO, StringIO
from pathlib import Path
import re
import sqlite3
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED

import simplejson as json
from django.http import HttpResponse

from config_parser import ConfigError, parse_config
from generation.sqlite_export import _identifier, write_tables


def _csv(columns, rows):
    def safe(value):
        if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
            return "'" + value
        return value

    stream = StringIO(newline="")
    writer = csv.writer(stream)
    writer.writerow([safe(k) for k in columns])
    for row in rows:
        writer.writerow([safe(row[k]) for k in columns])
    return stream.getvalue().encode("utf-8-sig")


def _sql(db, tables, config):
    # Define every table before inserting rows in dependency order.
    yield "BEGIN TRANSACTION;"
    for (ddl,) in db.execute("SELECT sql FROM sqlite_master WHERE type='table' ORDER BY rowid"):
        yield ddl + ";"
    for name in tables:
        table = _identifier(name)
        expressions = ", ".join(f"quote({_identifier(key)})" for key in config["tables"][name]["columns"])
        for values in db.execute(f"SELECT {expressions} FROM {table}"):
            yield f"INSERT INTO {table} VALUES ({', '.join(values)});"
    yield "COMMIT;"


def download(record, fmt):
    def file(content, ext, mime):
        response = HttpResponse(content, content_type=mime)
        response["Content-Disposition"] = f'attachment; filename="dataset-{record.pk}.{ext}"'
        return response

    if fmt == "yaml":
        return file(record.schema, "yaml", "application/yaml")
    if record.data is None:
        raise ConfigError("Сначала сгенерируйте набор")
    if fmt == "json":
        return file(record.data, "json", "application/json")
    config = parse_config(record.schema)
    tables = json.loads(record.data, use_decimal=True)
    if fmt == "csv":
        archive = BytesIO()
        with ZipFile(archive, "w", ZIP_DEFLATED) as out:
            for i, (name, rows) in enumerate(tables.items(), 1):
                content = _csv(config["tables"][name]["columns"], rows)
                if len(tables) == 1:
                    return file(content, "csv", "text/csv; charset=utf-8")
                safe_name = re.sub(r"[^\w-]", "_", name)[:80]
                out.writestr(f"{i}-{safe_name}.csv", content)
        return file(archive.getvalue(), "zip", "application/zip")
    if fmt in ("sqlite", "sql"):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "dataset.sqlite3"
            with closing(sqlite3.connect(path)) as db:
                db.execute("PRAGMA foreign_keys=ON")
                with db:
                    write_tables(db, config, tables)
                if fmt == "sql":
                    sql = "\n".join(_sql(db, tables, config))
                    return file(sql, "sql", "application/sql")
            return file(path.read_bytes(), "sqlite3", "application/vnd.sqlite3")
    raise ConfigError("Форматы выгрузки: csv, json, sql, sqlite, yaml")
