from decimal import Decimal
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

import simplejson as json

from config_parser import parse_config
from generation.deepseek import Settings
from generation.services import generate_dataset
from generation.validation import validate_batch


CONFIG = """
version: 1
description: Магазин
tables:
  sales:
    rows: 2
    description: Чеки
    columns:
      buyer: {type: integer, unique: true, references: {table: buyers, column: id}}
      amount: {type: decimal, constraints: {min: 0.01, decimal_places: 2}}
  buyers:
    rows: 2
    columns:
      id: {type: integer, primary_key: true, generation: {strategy: sequence, start: 8}}
      age: {type: integer, description: Нормальное распределение}
"""

SMOKE = """
version: 1
tables:
  sample:
    rows: 1
    columns:
      value: {type: integer, constraints: {allowed_values: [7]}}
"""


class GenerationTests(unittest.TestCase):
    @patch("generation.services.complete")
    def test_allowed_names_are_strings_during_generation(self, model):
        model.return_value = '{"rows":[{"name":"ok"},{"name":"no"}]}'
        result = generate_dataset(parse_config("""version: 1
tables:
  users:
    rows: 2
    columns:
      name: {type: string, constraints: {allowed_values: [ok, no]}}
"""))
        self.assertTrue(result.success, result.errors)
        self.assertEqual(result.tables["users"], [{"name": "ok"}, {"name": "no"}])
        model.assert_called_once()


    @patch("generation.services.complete")
    def test_related_batches_repair_and_save(self, model):
        model.side_effect = [
            '{"rows":[{"id":8,"age":43}]}', '{"rows":[{"id":9,"age":51}]}',
            '{"rows":[{"buyer":10,"amount":1}]}', '{"rows":[{"buyer":9,"amount":12.50}]}',
            '{"rows":[{"buyer":9,"amount":1}]}', '{"rows":[{"buyer":8,"amount":1.02}]}',
        ]
        with TemporaryDirectory() as directory:
            path = Path(directory) / "result.json"
            result = generate_dataset(parse_config(CONFIG), Settings(batch_size=1), output_path=path)
            self.assertTrue(result.success, result.errors)
            self.assertEqual(json.loads(path.read_text(), use_decimal=True), result.tables)
        self.assertEqual(result.tables["sales"][0]["amount"], Decimal("12.50"))
        self.assertEqual(len(result.warnings), 3)
        tasks = [json.loads(call.args[0][1]["content"]) for call in model.call_args_list]
        self.assertEqual(tasks[0]["definition"]["columns"]["age"]["description"], "Нормальное распределение")
        self.assertEqual(tasks[2]["parent_rows_by_foreign_key"]["buyer"], result.tables["buyers"])
        self.assertEqual(tasks[4]["parent_rows_by_foreign_key"]["buyer"], [result.tables["buyers"][0]])
        self.assertIn("внешний ключ 10", model.call_args_list[3].args[0][-1]["content"])
        self.assertIn("повтор", model.call_args_list[5].args[0][-1]["content"])

    @patch("generation.services.complete")
    def test_exhaustion_preserves_existing_file(self, model):
        model.side_effect = ['{"rows":[{"id":8,"age":20}]}', ' ', '{"rows":[]}']
        with TemporaryDirectory() as directory:
            path = Path(directory) / "output.json"
            path.write_text("original")
            result = generate_dataset(parse_config(CONFIG), Settings(batch_size=1, max_attempts=2), output_path=path)
            self.assertEqual(path.read_text(), "original")
        self.assertFalse(result.success)
        self.assertEqual(result.tables, {})
        self.assertIn("получено 0, требуется 1", result.errors[0])
        self.assertEqual(model.call_count, 3)

    def test_dynamic_fields(self):
        for spec, invalid in [
            ("{type: integer}", ["true", "1.0", "null", '"4"']),
            ("{type: boolean}", ["0"]),
            ("{type: date}", ['"2023-02-29"']),
            ("{type: datetime}", ['"2025-01-01T12:00:00"']),
            ("{type: string, constraints: {min_length: 1, max_length: 2}}", ['""', '"abc"']),
            ("{type: decimal, constraints: {min: 0, max: 1, decimal_places: 2}}",
             ["-1", "2", "0.11111111111111111111", "NaN"]),
            ("{type: integer, constraints: {allowed_values: [1]}}", ["2"]),
            ("{type: integer, generation: {strategy: sequence, start: 5}}", ["4"]),
        ]:
            config = parse_config("version: 1\ntables:\n  t:\n    rows: 1\n    columns:\n      x: " + spec)
            for value in invalid:
                with self.subTest(spec=spec, value=value), self.assertRaises(ValueError):
                    validate_batch('{"rows":[{"x":' + value + '}]}', config["tables"]["t"]["columns"], 1, 0, {}, {})

    @patch("generation.services.complete")
    def test_batch_rollback_nullable_unique_and_short_final_batch(self, model):
        config = parse_config("""
version: 1
tables:
  sample:
    rows: 5
    columns:
      code: {type: string, unique: true, nullable: true}
""")
        model.side_effect = [
            '{"rows":[{"code":"first"},{"code":"first"}]}',
            '{"rows":[{"code":"first"},{"code":"second"}]}',
            '{"rows":[{"code":null},{"code":null}]}',
            '{"rows":[{"code":"first"}]}',
            '{"rows":[{"code":"last"}]}',
        ]
        result = generate_dataset(config, Settings(batch_size=2))
        self.assertTrue(result.success, result.errors)
        self.assertEqual([r["code"] for r in result.tables["sample"]],
                         ["first", "second", None, None, "last"])
        self.assertEqual(len(result.warnings), 2)

    def test_exact_shape_and_json(self):
        columns = parse_config(SMOKE)["tables"]["sample"]["columns"]
        for raw in ('{}', '[]', '{"rows":[{}]}', '{"rows":[{"value":7,"x":1}]}',
                    '{"rows":[{"value":2,"value":7}]}', '{"rows":[{"value":7}],"extra":0}', 'bad'):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                validate_batch(raw, columns, 1, 0, {}, {})

    @patch.dict(os.environ, {"DEEPSEEK_API_KEY": "placeholder"})
    @patch("generation.services.time.sleep")
    @patch("generation.deepseek.requests.post")
    def test_transport_retry_and_payload(self, post, sleep):
        ok = Mock(status_code=200)
        ok.json.return_value = {"choices": [{"message": {"content": '{"rows":[{"value":7}]}'}}]}
        post.side_effect = [Mock(status_code=429), ok]
        result = generate_dataset(parse_config(SMOKE))
        self.assertTrue(result.success, result.errors)
        self.assertEqual(post.call_args.kwargs["json"]["response_format"], {"type": "json_object"})
        self.assertEqual(sleep.call_count, 1)

    @patch.dict(os.environ, {"DEEPSEEK_API_KEY": "placeholder"})
    @patch("generation.deepseek.requests.post", return_value=Mock(status_code=401))
    def test_auth_failure_is_final(self, post):
        result = generate_dataset(parse_config(SMOKE))
        self.assertFalse(result.success)
        self.assertIn("401", result.errors[0])
        post.assert_called_once()


class DeepSeekLiveTest(unittest.TestCase):
    @unittest.skipUnless(os.getenv("RUN_DEEPSEEK_LIVE") == "1", "set RUN_DEEPSEEK_LIVE=1")
    def test_one_row(self):
        result = generate_dataset(parse_config(SMOKE), Settings(max_attempts=1))
        self.assertTrue(result.success, result.errors)
        self.assertEqual(result.tables, {"sample": [{"value": 7}]})


class LocalKeyTests(unittest.TestCase):
    def test_file_key_and_environment_override(self):
        from generation.deepseek import _api_key

        with TemporaryDirectory() as directory:
            key_file = Path(directory) / "key"
            key_file.write_text("test-file-key\n")
            with patch("generation.deepseek.KEY_FILE", key_file), patch.dict(os.environ, clear=True):
                self.assertEqual(_api_key(), "test-file-key")
                os.environ["DEEPSEEK_API_KEY"] = "test-env-key"
                self.assertEqual(_api_key(), "test-env-key")
