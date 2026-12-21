from contextlib import closing
from io import StringIO
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command, CommandError
from django.test import Client, TestCase


SCHEMA = b"""version: 1
tables:
  orders:
    rows: 1
    columns:
      customer: {type: decimal, references: {table: customers, column: id}}
      paid: {type: boolean}
  customers:
    rows: 1
    columns:
      id: {type: decimal, primary_key: true}
"""
ANSWERS = ['{"rows":[{"id":123456789012345678.10}]}',
           '{"rows":[{"customer":123456789012345678.1,"paid":true}]}']


class SQLiteGenerationTests(TestCase):
    url = "/api/generations/"

    def setUp(self):
        self.client = Client(enforce_csrf_checks=True)
        self.client.force_login(get_user_model().objects.create_user("tester"))
        self.token = self.client.get(self.url).json()["csrfToken"]

    def upload(self, data):
        file = SimpleUploadedFile("config.yaml", data)
        return self.client.post(self.url, {"file": file}, HTTP_X_CSRFTOKEN=self.token)

    @patch("generation.services.complete", side_effect=ANSWERS)
    def test_download(self, model):
        response = self.upload(SCHEMA)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Disposition"], 'attachment; filename="dataset.sqlite3"')
        with TemporaryDirectory() as directory:
            path = Path(directory) / "download.sqlite3"
            path.write_bytes(response.content)
            with closing(sqlite3.connect(path)) as db:
                self.assertEqual(db.execute("PRAGMA integrity_check").fetchone(), ("ok",))
                self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])
                self.assertEqual(db.execute("PRAGMA foreign_key_list(orders)").fetchone()[2:5],
                                 ("customers", "customer", "id"))
                self.assertEqual(db.execute("SELECT id, paid FROM customers JOIN orders ON id=customer").fetchall(),
                                 [("123456789012345678.1", 1)])
        self.assertEqual(model.call_count, 2)

    @patch("generation.services.complete")
    def test_invalid_upload_before_model(self, model):
        self.assertEqual(self.upload(b"version: 1").status_code, 400)
        self.client.logout()
        self.token = self.client.get(self.url).json()["csrfToken"]
        self.assertEqual(self.upload(SCHEMA).status_code, 401)
        model.assert_not_called()

    @patch.dict("os.environ", {"DEEPSEEK_API_KEY": ""})
    def test_provider_error(self):
        response = self.upload(SCHEMA)
        self.assertEqual(response.status_code, 502)
        self.assertIn("DEEPSEEK_API_KEY", response.json()["error"])

    @patch("generation.services.complete", side_effect=ANSWERS)
    def test_command_preserves_existing_database(self, model):
        with TemporaryDirectory() as directory:
            source = Path(directory) / "input.yaml"
            output = Path(directory) / "data.sqlite3"
            source.write_bytes(SCHEMA)
            args = ("generate_sqlite", str(source), str(output))
            call_command(*args, stdout=StringIO())
            original = output.read_bytes()
            self.assertTrue(original.startswith(b"SQLite format 3"))
            with self.assertRaises(CommandError):
                call_command(*args)
            self.assertEqual(output.read_bytes(), original)
        self.assertEqual(model.call_count, 2)

    @patch("generation.services.complete")
    def test_injected_errors_in_download(self, model):
        schema = b"""version: 1
tables:
  sample:
    rows: 4
    columns:
      age: {type: integer, constraints: {min: 18}, errors: {percent: 25}}
"""
        self.assertEqual(self.upload(schema.replace(b"25", b"120")).status_code, 400)
        model.assert_not_called()
        def complete(messages, settings):
            import json
            task = json.loads(messages[1]["content"])
            if "targets" in task:
                return json.dumps({"edits": [{"index": task["targets"][0]["index"], "column": "age", "value": 15}]})
            return '{"rows":[{"age":20},{"age":21},{"age":22},{"age":23}]}'

        model.side_effect = complete
        response = self.upload(schema)
        self.assertEqual(response.status_code, 200)
        with TemporaryDirectory() as directory:
            path = Path(directory) / "download.sqlite3"
            path.write_bytes(response.content)
            with closing(sqlite3.connect(path)) as db:
                self.assertEqual(db.execute("SELECT COUNT(*), SUM(age<18) FROM sample").fetchone(), (4, 1))
        self.assertEqual(model.call_count, 2)
