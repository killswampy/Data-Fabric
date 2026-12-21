from decimal import Decimal
from pathlib import Path
import unittest

from config_parser import ConfigError, parse_config


FIXTURES = Path(__file__).with_name("fixtures")


class ConfigFileTests(unittest.TestCase):
    def test_invalid_files_report_expected_error(self):
        expected = {
            "missing_rows": "tables.items.rows: отсутствует обязательное поле",
            "missing_type": "tables.items.columns.id.type: отсутствует обязательное поле",
            "duplicate_rows": "Строка 5, столбец 5: повтор ключа ('rows')",
            "tab_indent": "Строка 4, столбец 1: found character '\\t' that cannot start any token",
            "unknown_parameter": "tables.items.columns.id.unqiue: неизвестный параметр",
            "sequence_overflow": "tables.items.columns.id.generation: последовательность выходит за границы",
            "decimal_capacity": "tables.items.columns.id.constraints: недостаточно допустимых значений",
            "self_reference": "tables: цикл ссылок items → items",
            "missing_target": "tables.items.columns.id.references: целевая колонка не существует",
            "invalid_date": "tables.items.columns.id.constraints.allowed_values[1]: значение нарушает тип или ограничения",
        }
        files = sorted((FIXTURES / "invalid").glob("*.yaml"))
        self.assertEqual({path.stem for path in files}, set(expected))
        for path in files:
            with self.subTest(file=path.name), path.open("rb") as stream:
                with self.assertRaises(ConfigError) as error:
                    parse_config(stream)
                self.assertEqual(str(error.exception), expected[path.stem])

    def test_minimal_file_applies_defaults(self):
        with (FIXTURES / "valid/minimal.yaml").open("rb") as stream:
            result = parse_config(stream)
        column = {"type": "integer", "nullable": False, "unique": False, "primary_key": False}
        self.assertEqual(result, {"version": 1, "tables": {"items": {"rows": 3, "columns": {"id": column}}}})

    def test_decimal_range_fits_exactly_three_unique_values(self):
        with (FIXTURES / "valid/decimal_boundary.yaml").open("rb") as stream:
            result = parse_config(stream)
        table = result["tables"]["items"]
        self.assertEqual(table["rows"], 3)
        column = table["columns"]["id"]
        self.assertTrue(column["unique"])
        self.assertEqual(column["constraints"], {"min": Decimal("0.11"), "max": Decimal("0.13"), "decimal_places": 2})
