import json
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.cache import cache
from django.test import TestCase

from config_parser import parse_config
from users.models import TokenPolicy
from generation.budget import owner

ADD = {"action": "add_table", "table": "books", "value": {
    "rows": 10, "columns": {"id": {"type": "integer", "primary_key": True}}}}


class AssistantTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user("reader")
        self.client.force_login(self.user)

    def ask(self, source=""):
        return self.client.post("/api/schemas/assist/", {"text": "Книги", "yaml": source},
                                content_type="application/json")

    @patch("jobs.schemas.deepseek.complete")
    def test_title_is_metadata_from_one_request(self, model):
        model.return_value = json.dumps({"title": "  Книжный\n магазин ", "operations": [ADD]})
        result = self.ask().json()
        self.assertEqual(result["title"], "Книжный магазин")
        self.assertNotIn("Книжный магазин", result["yaml"])
        model.assert_called_once()

    @patch("jobs.schemas.deepseek.complete")
    def test_long_title_keeps_whole_words(self, model):
        model.return_value = json.dumps({"title": "Интернет-магазин бытовой электроники", "operations": [ADD]})
        self.assertEqual(self.ask().json()["title"], "Интернет-магазин бытовой")

    @patch("jobs.schemas.deepseek.complete")
    def test_bad_title_keeps_valid_schema(self, model):
        for title in (None, [], "Новая схема", "a" * 27):
            model.return_value = json.dumps({"title": title, "operations": [ADD]})
            self.assertEqual(self.ask().json()["title"], "books")

    @patch("jobs.schemas.deepseek.complete")
    def test_create_edit_and_quota_context(self, model):
        def answer(messages, settings):
            self.assertEqual(owner.get(), self.user.pk)
            return json.dumps({"operations": [ADD]})
        model.side_effect = answer
        result = self.ask().json()
        self.assertEqual(result["title"], "books")
        self.assertIn("books", parse_config(result["yaml"])["tables"])
        model.side_effect = None
        model.return_value = json.dumps({"operations": [
            {"action": "set_rows", "table": "books", "value": 20},
            {"action": "add_column", "table": "books", "column": "price",
             "value": {"type": "decimal", "constraints": {"min": 0.1}}}]})
        changed = self.ask(result["yaml"]).json()
        self.assertNotIn("title", changed)
        books = parse_config(changed["yaml"])["tables"]["books"]
        self.assertEqual(books["rows"], 20)
        self.assertEqual(list(books["columns"]), ["id", "price"])
        self.assertEqual(len(model.call_args.args[0]), 2)

    @patch("jobs.schemas.deepseek.complete")
    def test_live_policy(self, model):
        model.return_value = json.dumps({"operations": [ADD]})
        TokenPolicy.objects.filter(pk=1).update(max_rows=7, max_columns=3)
        limits = self.client.get("/api/schemas/limits/").json()
        self.assertEqual(limits["table_rows"], 7)
        self.assertEqual(self.ask().status_code, 400)
        self.assertIn(json.dumps(limits), model.call_args.args[0][0]["content"])
        TokenPolicy.objects.filter(pk=1).update(max_rows=20)
        source = self.ask().json()["yaml"]
        for field in ("max_cells", "max_table_rows", "max_rows"):
            TokenPolicy.objects.filter(pk=1).update(**{field: 2})
            self.assertEqual(self.client.post("/api/schemas/validate/", {"yaml": source},
                                              content_type="application/json").status_code, 400)
            TokenPolicy.objects.filter(pk=1).update(**{field: 20})

    @patch("jobs.schemas.deepseek.complete")
    def test_reject_invalid(self, model):
        for result in ('plain text', '{"operations":[{"action":"other","table":"x"}]}',
                       '{"operations":[]}', '{"operations":[],"extra":"unexpected"}'):
            model.return_value = result
            self.assertEqual(self.ask().status_code, 400)
        self.assertEqual(self.ask("bad: yaml").status_code, 400)
        self.assertEqual(self.ask().status_code, 429)
        self.client.logout()
        self.assertEqual(self.ask().status_code, 401)
        self.assertEqual(model.call_count, 4)

    @patch("jobs.schemas.deepseek.complete")
    def test_links_and_invalid_removal(self, model):
        model.return_value = json.dumps({"operations": [ADD, {"action": "add_table", "table": "sales",
            "value": {"rows": 3, "columns": {"book": {"type": "integer",
            "references": {"table": "books", "column": "id"}}}}}]})
        source = self.ask().json()["yaml"]
        model.return_value = json.dumps({"operations": [
            {"action": "rename_table", "table": "books", "name": "titles"},
            {"action": "rename_column", "table": "titles", "column": "id", "name": "code"}]})
        changed = self.ask(source).json()["yaml"]
        ref = parse_config(changed)["tables"]["sales"]["columns"]["book"]["references"]
        self.assertEqual(ref, {"table": "titles", "column": "code"})
        model.return_value = json.dumps({"operations": [{"action": "remove_table", "table": "titles"}]})
        self.assertEqual(self.ask(changed).status_code, 400)

    def test_admin_limits(self):
        self.user.is_superuser = self.user.is_staff = True
        self.user.save()
        page = self.client.get("/admin/users/tokenpolicy/1/change/")
        self.assertContains(page, "Строк в одной таблице")
        self.assertContains(page, "Столбцов в одной таблице")
        response = self.client.post("/admin/users/tokenpolicy/1/change/", {
            "default_limit": 75000, "max_tables": 20, "max_cells": 150000, "max_rows": 10000,
            "max_table_rows": 7500, "max_prompt": 4500, "max_columns": 50, "_save": "Save"
        })
        self.assertEqual(response.status_code, 302)
        limits = self.client.get("/api/schemas/limits/").json()
        self.assertEqual((limits["rows"], limits["table_rows"], limits["columns"]), (10000, 7500, 50))

    @patch("jobs.schemas.deepseek.complete")
    def test_create_after_reset(self, model):
        model.return_value = json.dumps({"operations": [ADD]})
        source = self.ask().json()["yaml"]
        self.assertIn("CREATE a new schema", model.call_args.args[0][0]["content"])
        model.return_value = json.dumps({"operations": [{"action": "set_rows", "table": "books", "value": 7}]})
        self.assertEqual(self.ask(source).status_code, 200)
        self.assertIn("EDIT the supplied", model.call_args.args[0][0]["content"])
        self.assertEqual(self.ask("").status_code, 400)
        model.return_value = json.dumps({"operations": [ADD]})
        self.assertEqual(self.ask("").json()["yaml"], source)

    @patch("jobs.schemas.deepseek.complete")
    def test_order_statuses(self, model):
        import yaml
        source = yaml.safe_dump({"version": 1, "tables": {"orders": ADD["value"]}})
        for prompt in ("add order statuses: in progress, completed, cancelled", "Добавь статусы заказа: новый, выполнен"):
            response = self.client.post("/api/schemas/assist/", {"text": prompt, "yaml": source},
                                        content_type="application/json")
            source = response.json()["yaml"]
            field = parse_config(source)["tables"]["orders"]["columns"]["status"]
            self.assertEqual(field["constraints"]["allowed_values"], prompt.split(": ")[1].split(", "))
        model.assert_not_called()

    def test_registration_closed(self):
        TokenPolicy.objects.filter(pk=1).update(registration_open=False)
        self.client.logout()
        self.assertFalse(self.client.get("/api/auth/me/").json()["registrationOpen"])
        self.assertEqual(self.client.post("/api/auth/register/", {"email": "new@example.test"}).status_code, 409)
        self.assertEqual(self.client.get("/editor/").status_code, 200)
