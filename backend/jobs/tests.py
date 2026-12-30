from contextlib import closing
from io import BytesIO
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from unittest.mock import patch
from zipfile import ZipFile

from django.contrib.auth import get_user_model
from django.test import TestCase, Client, override_settings

from config_parser import parse_config
from core.api import generation_slot
from generation.test_sqlite import SCHEMA, ANSWERS


class SiteTests(TestCase):
    def setUp(self):
        self.client.force_login(get_user_model().objects.create_user("test-owner"))
        self.jobs = "/api/jobs/"
        self.schemas = "/api/schemas/"

    def post(self, url, data):
        return self.client.post(url, data, content_type="application/json")

    def test_optional_pagination(self):
        for _ in range(3):
            self.assertEqual(self.post(self.schemas, {"yaml": SCHEMA.decode()}).status_code, 201)
        full = self.client.get(self.jobs).json()
        self.assertEqual(set(full), {"items"})
        first = self.client.get(self.jobs, {"limit": 2}).json()
        last = self.client.get(self.jobs, {"offset": 2}).json()
        self.assertTrue(first["has_more"])
        self.assertFalse(last["has_more"])
        self.assertEqual(first["items"] + last["items"], full["items"])
        for params in ({"limit": 0}, {"limit": 101}, {"offset": -1}, {"limit": "abc"}):
            self.assertEqual(self.client.get(self.jobs, params).status_code, 400)

    @override_settings(REDIS_URL="redis://unused")
    @patch("jobs.views.enqueue.delay")
    def test_cancel_endpoint(self, publish):
        job = self.post(self.jobs, {"yaml": SCHEMA.decode(), "background": True}).json()
        url = self.jobs + job["id"] + "/cancel/"
        other = Client()
        other.force_login(get_user_model().objects.create_user("other"))
        self.assertEqual(other.post(url, {}, content_type="application/json").status_code, 404)
        self.assertEqual(self.client.get(url).status_code, 405)
        for _ in range(2):
            self.assertEqual(self.post(url, {}).json()["state"], "cancelled")

    def test_auth_with_frontend_fields(self):
        self.client.logout()
        data = {"name": "Иван", "email": "Ivan@example.com", "password": "Site-Test-983-X"}
        registered = self.post("/api/auth/register/", data)
        self.assertEqual(registered.status_code, 201, registered.content)
        self.assertEqual(registered.json()["user"]["name"], "Иван")
        self.post("/api/auth/logout/", {})
        self.assertEqual(self.client.get(self.jobs).status_code, 401)
        data["email"] = data["email"].lower()
        self.assertEqual(self.post("/api/auth/register/", data).status_code, 400)
        self.assertEqual(self.post("/api/auth/login/", data).json()["user"]["email"], data["email"])

    @patch("generation.services.complete", side_effect=ANSWERS)
    def test_preview_and_downloads(self, provider):
        response = self.post(self.jobs, {"yaml": SCHEMA.decode()})
        self.assertEqual(response.status_code, 201, response.content)
        body = response.json()
        self.assertEqual(body["tables"]["customers"]["rows"], [["123456789012345678.10"]])
        url = self.jobs + body["id"] + "/export/?format="
        self.assertEqual(self.client.get(url+"yaml").content, SCHEMA)
        self.assertIn(b"123456789012345678.10", self.client.get(url+"json").content)
        with ZipFile(BytesIO(self.client.get(url+"csv").content)) as archive:
            self.assertEqual(archive.namelist(), ["1-customers.csv", "2-orders.csv"])
            self.assertIn(b"123456789012345678.10", archive.read("1-customers.csv"))
        with closing(sqlite3.connect(":memory:")) as db:
            db.execute("PRAGMA foreign_keys=ON")
            db.executescript(self.client.get(url+"sql").content.decode())
            self.assertEqual(db.execute("SELECT COUNT(*) FROM orders").fetchone(), (1,))
        with TemporaryDirectory() as folder:
            path = Path(folder) / "data.sqlite3"
            path.write_bytes(self.client.get(url+"sqlite").content)
            with closing(sqlite3.connect(path)) as db:
                self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])
        self.assertEqual(provider.call_count, 2)

    def test_owner_history_and_csrf(self):
        result = self.post(self.schemas, {"yaml": SCHEMA.decode()}).json()
        url = self.jobs + result["id"] + "/"
        other = Client(enforce_csrf_checks=True)
        other.force_login(get_user_model().objects.create_user("other"))
        self.assertEqual(other.post(self.schemas, {}).status_code, 403)
        self.assertEqual(other.get(self.jobs).json()["items"], [])
        self.assertEqual(other.get(url).status_code, 404)
        self.assertEqual(other.get(url+"export/?format=yaml").status_code, 404)
        token = other.get("/api/auth/me/").json()["csrfToken"]
        self.assertEqual(other.delete(url, HTTP_X_CSRFTOKEN=token).status_code, 404)
        self.assertEqual(other.patch(url, {"archived": True}, content_type="application/json",
                                     HTTP_X_CSRFTOKEN=token).status_code, 404)
        for key, section in (("bookmarked", "bookmarks"), ("archived", "archive")):
            r = self.client.patch(url, {key: True}, content_type="application/json")
            self.assertTrue(r.json()[key])
            self.assertEqual(len(self.client.get(self.jobs+"?section="+section).json()["items"]), 1)
        self.assertEqual(self.client.get(self.jobs).json()["items"], [])
        self.assertEqual(self.client.delete(url).status_code, 200)

    @patch("generation.deepseek.complete", return_value='{"version":1,"tables":{"items":{"rows":2,"columns":{"v":{"type":"integer"}}}}}')
    def test_conversion(self, provider):
        metadata = [
            {"schema": "public", "table": "users", "column": "id", "type": "bigint", "primary_key": True},
            {"schema": "public", "table": "orders", "column": "uid", "type": "integer",
             "references": {"schema": "public", "table": "users", "column": "id"}},
        ]
        url = self.schemas + "postgres/"
        self.assertIn("references:", self.post(url, {"metadata": metadata}).json()["yaml"])
        metadata[0]["composite"] = True
        self.assertEqual(self.post(url, {"metadata": metadata}).status_code, 400)
        self.assertEqual(self.post(url, {"metadata": "bad"}).status_code, 400)
        provider.assert_not_called()
        self.assertEqual(self.post(self.schemas+"from-text/", {"text": "items"}).status_code, 404)
        provider.assert_not_called()

    @patch("generation.services.complete")
    def test_limits_before_provider(self, provider):
        self.assertEqual(self.post(self.jobs, {"yaml": SCHEMA.decode().replace("rows: 1", "rows: 6000")}).status_code, 400)
        with generation_slot(get_user_model().objects.get(username="test-owner").pk):
            self.assertEqual(self.post(self.jobs, {"yaml": SCHEMA.decode()}).status_code, 429)
        provider.assert_not_called()

    @patch("generation.services.complete", return_value='{"rows":[{"title":"=2+2","id":11}]}')
    def test_sql_column_order_and_csv_text(self, provider):
        source = """version: 1
tables:
  sample:
    rows: 1
    columns:
      id: {type: integer, primary_key: true}
      title: {type: string}
"""
        pk = self.post(self.jobs, {"yaml": source}).json()["id"]
        url = f"/api/jobs/{pk}/export/?format="
        self.assertIn(b"11,'=2+2", self.client.get(url+"csv").content)
        with closing(sqlite3.connect(":memory:")) as db:
            db.executescript(self.client.get(url+"sql").content.decode())
            self.assertEqual(db.execute("SELECT id, title FROM sample").fetchone(), (11, "=2+2"))

    @patch("generation.services.complete")
    @patch("generation.deepseek.complete")
    def test_sqlite_import(self, model, generator):
        query = (Path(__file__).resolve().parents[2] / "frontend/src/sqlite.sql").read_text()
        url = self.schemas + "sqlite/"
        with closing(sqlite3.connect(":memory:")) as db:
            db.executescript("""
                CREATE TABLE people(id INTEGER PRIMARY KEY, email VARCHAR(80) UNIQUE NOT NULL);
                INSERT INTO people VALUES(1, 'private@example.org');
                CREATE TABLE orders(id INTEGER PRIMARY KEY, owner INT REFERENCES people,
                                    total NUMERIC(8,2), paid BOOLEAN);
            """)
            metadata = db.execute(query).fetchone()[0]
            self.assertNotIn("private@example.org", metadata)
            response = self.post(url, {"metadata": [{"schema": metadata}]})
            self.assertEqual(response.status_code, 200, response.content)
            source = response.json()["yaml"]
            tables = parse_config(source)["tables"]
            self.assertTrue(tables["people"]["columns"]["email"]["unique"])
            cols = tables["orders"]["columns"]
            self.assertEqual(cols["owner"]["references"], {"table": "people", "column": "id"})
            self.assertTrue(cols["owner"]["nullable"])
            self.assertEqual(cols["total"]["type"], "decimal")
            self.assertEqual(cols["paid"]["type"], "boolean")
            self.assertEqual(self.post(self.schemas, {"yaml": source}).status_code, 201)
            db.execute("CREATE TABLE pairs(a INT, b INT, PRIMARY KEY(a,b))")
            metadata = db.execute(query).fetchone()[0]
            self.assertEqual(self.post(url, {"metadata": metadata}).status_code, 400)
        model.assert_not_called()
        generator.assert_not_called()

    def test_postgres_plain_column_and_invalid_flag(self):
        col = {"schema": "public", "table": "people", "column": "title", "type": "text",
               "primary_key": None, "unique": None, "composite": None}
        url = self.schemas + "postgres/"
        self.assertEqual(self.post(url, {"metadata": [col]}).status_code, 200)
        col["primary_key"] = "false"
        self.assertEqual(self.post(url, {"metadata": [col]}).status_code, 400)

    @override_settings(REDIS_URL="redis://unused")
    @patch("jobs.views.enqueue.delay")
    def test_queue_cancel_and_owner(self, publish):
        payload = {"yaml": SCHEMA.decode(), "background": True}
        result = self.post(self.jobs, payload)
        self.assertEqual(result.status_code, 202)
        pk = result.json()["id"]
        publish.assert_called_once_with(pk)
        duplicate = self.post(self.jobs, payload)
        self.assertEqual(duplicate.status_code, 429)
        self.assertEqual(duplicate.json()["item"]["id"], pk)
        history = self.client.get(self.jobs).json()["items"][0]
        self.assertEqual((history["state"], history["done"], history["total"]), ("queued", 0, 2))
        self.assertEqual(self.client.get(self.jobs+pk+"/").json()["yaml"], payload["yaml"])
        url = self.jobs + pk + "/progress/"
        other = Client()
        other.force_login(get_user_model().objects.create_user("other"))
        self.assertEqual(other.get(url).status_code, 404)
        self.assertEqual(other.post(url, {"cancel": True}, content_type="application/json").status_code, 404)
        self.assertEqual(self.client.get(self.jobs+"?section=active").json()["item"]["id"], pk)
        self.assertEqual(self.post(url, {"cancel": True}).json()["state"], "cancelled")
        from .tasks import generate
        generate.run(pk)
        self.assertEqual(self.client.get(url).json()["state"], "cancelled")
        self.assertEqual(self.post(self.jobs, payload).status_code, 202)

    @patch("generation.services.complete", side_effect=ANSWERS)
    @patch("jobs.views.enqueue.delay")
    def test_worker_progress_and_duplicate_delivery(self, publish, provider):
        from .tasks import generate
        with override_settings(REDIS_URL="redis://unused"):
            pk = self.post(self.jobs, {"yaml": SCHEMA.decode(), "background": True}).json()["id"]
        generate.run(pk)
        generate.run(pk)
        status = self.client.get(self.jobs+pk+"/progress/").json()
        self.assertEqual((status["state"], status["done"], status["total"]), ("complete", 2, 2))
        self.assertEqual(provider.call_count, 2)
        self.assertTrue(self.client.get(self.jobs+pk+"/").json()["generated"])

    @override_settings(REDIS_URL="")
    @patch("generation.services.complete")
    def test_background_requires_queue(self, provider):
        response = self.post(self.jobs, {"yaml": SCHEMA.decode(), "background": True})
        self.assertEqual(response.status_code, 503)
        self.assertFalse(self.client.get(self.jobs+"?section=active").json()["available"])
        provider.assert_not_called()
