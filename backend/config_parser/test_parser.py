from pathlib import Path
import unittest

import yaml

from config_parser import ConfigError, parse_config


EXAMPLE = Path(__file__).resolve().parents[1] / "src" / "example-generation.yaml"


def config(column, rows=3):
    return {"version": 1, "tables": {"items": {"rows": rows, "columns": {"value": column}}}}


class ParserTests(unittest.TestCase):
    def test_text_enum_legacy_scalars(self):
        source = """version: 1
tables:
  users:
    rows: 5
    columns:
      name:
        constraints: {allowed_values: [ok, no, yes, on, off, 2026-01-02, "false", "001"]}
        type: string
      flag: {type: boolean, constraints: {allowed_values: [true, false]}}
      day: {type: date, constraints: {allowed_values: [2026-01-02]}}
"""
        columns = parse_config(source)["tables"]["users"]["columns"]
        self.assertEqual(columns["name"]["constraints"]["allowed_values"],
                         ["ok", "no", "yes", "on", "off", "2026-01-02", "false", "001"])
        self.assertEqual(columns["flag"]["constraints"]["allowed_values"], [True, False])
        self.assertEqual(columns["day"]["constraints"]["allowed_values"], ["2026-01-02"])
        with self.assertRaises(ConfigError):
            parse_config(source.replace("allowed_values: [ok", "min_length: 3, allowed_values: [ok"))

    def test_example_file(self):
        with EXAMPLE.open("rb") as stream:
            result = parse_config(stream)
        expected = yaml.safe_load(EXAMPLE.read_text(encoding="utf8"))
        for table in expected["tables"].values():
            for col in table["columns"].values():
                col.setdefault("nullable", False)
                col.setdefault("primary_key", False)
                col.setdefault("unique", col["primary_key"])
        self.assertEqual(result, expected)

    def test_invalid_documents(self):
        for source, error in [
            ("", "объект"), ("version: [1", "Строка 1, столбец"),
            ("version: 1\nversion: 2", "Строка 2, столбец 1"),
            ("version: 1", "tables"), ("version: 1\ntables: {}", "tables"),
            ("version: true\ntables: {}", "version"), ("[]", "объект"),
            ("!!python/object:builtins.dict {}", "Строка"),
            ("version: 1\n---\n{}", "Строка"), ("{version: 1, tables: {}, typo: 2}", "typo"),
        ]:
            with self.subTest(source=source), self.assertRaisesRegex(ConfigError, error):
                parse_config(source)

    def test_table_fields(self):
        for table, path in [
            ({"columns": {}}, "rows"), ({"rows": 1}, "columns"),
            ({"rows": True, "columns": {}}, "rows"), ({"rows": 0, "columns": {}}, "rows"),
            ({"rows": 1, "columns": {}}, "columns"),
            ({"rows": 1, "columns": {"a": {"type": "integer", "primary_key": True},
                                      "b": {"type": "integer", "primary_key": True}}}, "columns"),
        ]:
            with self.subTest(table=table), self.assertRaisesRegex(ConfigError, path):
                parse_config(yaml.safe_dump({"version": 1, "tables": {"x": table}}))

    def test_invalid_columns(self):
        for col, error in [
            ({}, "type"), ({"type": "money"}, "type"), ({"type": "string", "typo": 1}, "typo"),
            ({"type": "integer", "nullable": "false"}, "nullable"),
            ({"type": "integer", "primary_key": True, "unique": False}, "primary_key"),
            ({"type": "integer", "constraints": {"min": 3, "max": 2}}, "min"),
            ({"type": "string", "constraints": {"min_length": -1}}, "min_length"),
            ({"type": "decimal", "constraints": {"decimal_places": True}}, "decimal_places"),
            ({"type": "string", "constraints": {"max": 1}}, "max"),
            ({"type": "boolean", "constraints": {"allowed_values": [1]}}, "allowed_values"),
            ({"type": "date", "constraints": {"allowed_values": ["2025-02-29"]}}, "allowed_values"),
            ({"type": "datetime", "constraints": {"allowed_values": ["2025-01-01T00:00:00"]}}, "allowed_values"),
            ({"type": "integer", "unique": True, "constraints": {"allowed_values": [1, 1, 2]}}, "constraints"),
            ({"type": "boolean", "unique": True}, "constraints"),
            ({"type": "decimal", "constraints": {"min": 1.1, "max": 1.8, "decimal_places": 0}}, "constraints"),
            ({"type": "integer", "generation": {"strategy": "sequence"}}, "start"),
            ({"type": "integer", "generation": {"strategy": "sequence", "start": 2},
              "constraints": {"allowed_values": [2, 4]}}, "generation"),
            ({"type": "string", "generation": {"strategy": "semantic", "kind": "unknown"}}, "kind"),
        ]:
            with self.subTest(col=col), self.assertRaisesRegex(ConfigError, error):
                parse_config(yaml.safe_dump(config(col)))

    def test_dates_and_optional_unique(self):
        for kind, value in [("date", "2024-02-29"), ("datetime", "2025-01-01T00:00:00Z"),
                            ("boolean", False)]:
            col = {"type": kind, "unique": True, "nullable": True, "constraints": {"allowed_values": [value]}}
            result = parse_config(yaml.safe_dump(config(col)))
            self.assertEqual(result["tables"]["items"]["columns"]["value"]["constraints"]["allowed_values"], [value])

    def test_references(self):
        def linked():
            data = config({"type": "integer", "references": {"table": "parent", "column": "id"}})
            data["tables"]["parent"] = {"rows": 2, "columns": {"id": {"type": "integer", "primary_key": True,
                                                                        "generation": {"strategy": "sequence", "start": 1}}}}
            return data

        self.assertEqual(list(parse_config(yaml.safe_dump(linked(), sort_keys=False))["tables"]), ["items", "parent"])
        for change in [{"references": {"table": "missing", "column": "id"}},
                       {"references": {"table": "parent", "column": "missing"}},
                       {"type": "string"}, {"unique": True}, {"constraints": {"min": 3}},
                       {"generation": {"strategy": "sequence", "start": 1}}]:
            data = linked()
            data["tables"]["items"]["columns"]["value"].update(change)
            with self.subTest(change=change), self.assertRaisesRegex(ConfigError, "references"):
                parse_config(yaml.safe_dump(data))

    def test_cycles(self):
        for target in ("a", "b"):
            tables = {}
            for name, other in [("a", target), ("b", "a")]:
                tables[name] = {"rows": 1, "columns": {"id": {"type": "integer", "unique": True,
                                                              "references": {"table": other, "column": "id"}}}}
            with self.subTest(target=target), self.assertRaisesRegex(ConfigError, "цикл"):
                parse_config(yaml.safe_dump({"version": 1, "tables": tables}))
