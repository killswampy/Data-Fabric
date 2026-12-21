from contextlib import closing
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

import simplejson as json

from config_parser import ConfigError, parse_config
from .deepseek import ProviderError, Settings
from .services import generate_dataset
from .sqlite_export import generate_sqlite

SCHEMA = Path(__file__).resolve().parents[1] / "src/example-errors.yaml"
SAMPLE = """version: 1
error_seed: 7
tables:
  sample:
    rows: 10
    columns:
      age: {type: integer, constraints: {min: 18}, errors: {percent: 25}}
      city: {type: string, description: "Ошибка — название океана", errors: {percent: 100}}
      note: {type: string, description: "Ошибка — null", errors: {percent: 10}}
      other: {type: integer, errors: {percent: 0}}
"""


def reply(messages, settings):
    task = json.loads(messages[1]["content"])
    if "targets" not in task:
        return json.dumps({"rows": [dict(age=20, city="Rome", note="ok", other=7)] * task["count"]})
    values = {"age": 14, "city": "Indian Ocean", "note": None}
    return json.dumps({"edits": [
        {"index": target["index"], "column": key, "value": values[key]}
        for target in task["targets"] for key in target["columns"]
    ]})


class InjectionTests(TestCase):
    def test_bad_rules(self):
        for spec in ("percent: -1", "percent: 101", "percent: true", "percent: '4'",
                     "percent: 10, value: 17", "percent: 2, description: bad"):
            with self.subTest(spec=spec), self.assertRaisesRegex(ConfigError, "age.errors"):
                parse_config(SCHEMA.read_text().replace("percent: 20", spec, 1))
        for key in ("id", "customer_id"):
            with self.assertRaises(ConfigError):
                parse_config(SCHEMA.read_text().replace(f"      {key}:\n", f"      {key}:\n        errors: {{percent: 5}}\n"))
        with self.assertRaisesRegex(ConfigError, "цель ссылки"):
            parse_config(SCHEMA.read_text().replace("primary_key: true", "unique: true\n        errors: {percent: 10}", 1))

    @patch("generation.services.complete", side_effect=reply)
    def test_seed_across_batch_sizes_and_exports(self, complete):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "data.json"
            result = generate_dataset(parse_config(SAMPLE), Settings(batch_size=3), output_path=path)
            self.assertTrue(result.success, result.errors)
            self.assertEqual(complete.call_count, 8)
            tasks = [json.loads(c.args[0][1]["content"]) for c in complete.call_args_list]
            self.assertTrue(all("targets" not in t for t in tasks[:4]))
            self.assertTrue(all(len(t["targets"]) <= 3 for t in tasks[4:]))
            self.assertEqual(tasks[-1]["definition"]["columns"]["city"]["description"], "Ошибка — название океана")
            self.assertEqual(tasks[-1]["targets"][0]["row"]["city"], "Rome")
            rows = json.loads(path.read_text())["sample"]
            self.assertEqual(rows, result.tables["sample"])
            self.assertEqual(sum(r["age"] == 14 for r in rows), 3)
            self.assertEqual(sum(r["note"] is None for r in rows), 1)
            self.assertTrue(all(r["city"] == "Indian Ocean" and r["other"] == 7 for r in rows))
            output = path.with_suffix(".sqlite3")
            generate_sqlite(SAMPLE, output)
            with closing(sqlite3.connect(output)) as db:
                self.assertEqual(db.execute("SELECT * FROM sample ORDER BY rowid").fetchall(),
                                 [tuple(r.values()) for r in rows])
                self.assertEqual([r[3] for r in db.execute("PRAGMA table_info(sample)")], [1, 1, 0, 1])

    @patch("generation.services.complete", side_effect=reply)
    def test_no_extra_call_when_all_counts_round_to_zero(self, model):
        config = parse_config(SAMPLE)
        for col in config["tables"]["sample"]["columns"].values():
            col["errors"]["percent"] = 1
        self.assertTrue(generate_dataset(config).success)
        model.assert_called_once()

    @patch("generation.services.complete")
    def test_retry_same_targets_without_partial_edits(self, model):
        schema = """version: 1
tables:
  sample:
    rows: 2
    columns:
      email:
        type: string
        unique: true
        generation: {strategy: semantic, kind: internet.email}
        errors: {percent: 100}
"""
        clean = '{"rows":[{"email":"a@example.com"},{"email":"b@example.com"}]}'
        good = [{"index": i, "column": "email", "value": f"broken{i}"} for i in range(2)]
        for bad in ([], good[:1], good + good, [good[0], dict(good[1], value="broken0")],
                    [good[0], dict(good[1], value="valid@example.com")],
                    [dict(good[0], column="id"), good[1]], [dict(good[0], index=-1), good[1]]):
            with self.subTest(bad=bad):
                model.reset_mock()
                model.side_effect = [clean, json.dumps({"edits": bad}), json.dumps({"edits": good})]
                result = generate_dataset(parse_config(schema))
                self.assertTrue(result.success, result.errors)
                self.assertEqual(model.call_count, 3)
                self.assertEqual(model.call_args_list[1].args[0][1], model.call_args_list[2].args[0][1])
                self.assertEqual(result.tables["sample"], [{"email": "broken0"}, {"email": "broken1"}])

    @patch("generation.services.complete")
    def test_no_local_fallback_or_partial_database(self, model):
        def valid_instead_of_error(messages, settings):
            return reply(messages, settings).replace('"value": 14', '"value": 19')

        model.side_effect = valid_instead_of_error
        with TemporaryDirectory() as directory:
            path = Path(directory) / "test.sqlite3"
            with self.assertRaisesRegex(ProviderError, "намеренные ошибки"):
                generate_sqlite(SAMPLE, path)
            self.assertFalse(path.exists())
            self.assertEqual(model.call_count, 4)
