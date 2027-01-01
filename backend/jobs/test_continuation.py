from contextlib import nullcontext
import json
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.cache import cache
from django.test import TestCase, override_settings

from generation.exceptions import ProviderError
from .models import Dataset
from .tasks import generate
from .test_batches import SCHEMA, answer


@override_settings(REDIS_URL="")
class ContinuationTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user("owner")
        self.client.force_login(self.user)

    def post(self, url, data):
        return self.client.post("/api/"+url, data, content_type="application/json")

    @patch("jobs.views._available", return_value=True)
    @patch("jobs.views.enqueue.delay")
    @patch("jobs.tasks.spare_generation_slot", return_value=nullcontext(False))
    @patch("generation.services.complete")
    def test_worker_resumes_at_row_51(self, model, slot, enqueue, available):
        item = Dataset.objects.create(owner=self.user, schema=SCHEMA, state="queued",
                                      total=100, table_count=1, title="Customers", tokens=19)
        offsets = []

        def fake(messages, settings):
            offset = json.loads(messages[1]["content"])["offset"]
            offsets.append(offset)
            if len(offsets) == 3:
                raise ProviderError("interrupted")
            return answer(messages)

        model.side_effect = fake
        generate.run(str(item.pk))
        url = f"jobs/{item.pk}/"
        status = self.client.get("/api/"+url).json()
        self.assertEqual((status["state"], status["done"], status["can_resume"]), ("failed", 50, True))
        self.assertFalse(status["tables"])
        self.assertEqual(self.post(url+"resume/", {}).status_code, 202)
        self.assertEqual(self.post(url+"resume/", {}).status_code, 400)
        enqueue.assert_called_once_with(str(item.pk))
        generate.run(str(item.pk))
        item.refresh_from_db()
        self.assertEqual(offsets, [0, 25, 50, 50, 75])
        self.assertEqual((item.state, item.done, item.checkpoint, item.tokens), ("complete", 100, "", 19))
        rows = json.loads(item.data)["customers"]
        self.assertEqual(len(set(row["email"] for row in rows)), 100)
        self.assertEqual(Dataset.objects.count(), 1)

    def test_cell_revision_ownership_and_export(self):
        data = {"customers": [{"id": 1, "email": "a@a.com"}, {"id": 2, "email": "b@a.com"}]}
        item = Dataset.objects.create(owner=self.user, schema=SCHEMA.replace("100","2"),
                                      state="complete", data=json.dumps(data))
        url = f"/api/jobs/{item.pk}/"
        def edit(value):
            return self.client.patch(url+"cell/", {"table":"customers","row":1,"column":"email",
                                     "value":value,"revision":0}, content_type="application/json")
        self.assertEqual(edit("a@a.com").status_code, 400)
        self.assertEqual(edit("new@a.com").status_code, 200)
        self.assertEqual(edit("stale@a.com").status_code, 409)
        data["customers"][1]["email"] = "new@a.com"
        self.assertEqual(json.loads(self.client.get(url+"export/?format=json").content), data)
        self.client.force_login(User.objects.create_user("other"))
        self.assertEqual(edit("other@a.com").status_code, 404)
        self.assertEqual(self.post(url[5:]+"resume/", {}).status_code, 404)

    @patch("jobs.schemas.deepseek.complete")
    def test_chat_only_designs_schema(self, model):
        model.return_value = json.dumps({"mcp":True,"operations":[{"action":"add_table","table":"items",
            "value":{"rows":2,"columns":{"title":{"type":"string"},"published":{"type":"date",
            "constraints":{"min":"2026-05-18"}}}}}]})
        reply = self.post("schemas/assist/", {"text":"Реальные новости Екатеринбурга"})
        self.assertEqual(reply.status_code,200)
        self.assertIn("mcp: true",reply.json()["yaml"])
        self.assertIn("Екатеринбурга",reply.json()["yaml"])
        self.assertIn(">= 2026-05-18",reply.json()["yaml"])
        self.assertNotIn("generated",reply.json())
        model.assert_called_once()
        self.assertFalse(Dataset.objects.exists())

    @patch("jobs.research.lookup")
    @patch("jobs.research.deepseek.complete")
    def test_mcp_provider(self, model, lookup):
        from .research import generation_context
        plan = {"search":[{"language":"ru","query":"Спутники Марса"}]}
        model.return_value=json.dumps(plan)
        lookup.return_value=[{"text":"Фобос","url":"https://ru.wikipedia.org/?curid=1"}]
        self.assertIn("Фобос",generation_context("query",None))
        lookup.assert_called_once_with([("search",plan["search"][0])])

    @patch("jobs.views._available", return_value=True)
    @patch("jobs.views.enqueue.delay")
    def test_cancelled_checkpoint_survives_queue_and_remains_private(self, enqueue, available):
        item = Dataset.objects.create(owner=self.user, schema=SCHEMA, state="running", done=1,
                                      checkpoint='{"tables":{"customers":[{"id":1,"email":"a@b.co"}]}}')
        url = f"jobs/{item.pk}/"
        self.assertTrue(self.post(url+"cancel/", {}).json()["can_resume"])
        self.assertEqual(self.post(url+"resume/", {}).json()["done"], 1)
        item.refresh_from_db()
        self.assertTrue(item.checkpoint)
        self.assertEqual(item.state, "queued")

    def test_edits_preserve_links(self):
        item = Dataset.objects.create(owner=self.user, state="complete", schema="""version: 1
tables:
  users:
    rows: 1
    columns:
      id: {type: integer, primary_key: true}
  orders:
    rows: 1
    columns:
      customer: {type: integer, references: {table: users, column: id}}
""", data='{"users":[{"id":1}],"orders":[{"customer":1}]}')
        for table, field in (("users","id"), ("orders","customer")):
            response = self.client.patch(f"/api/jobs/{item.pk}/cell/", {
                "revision":0, "table":table, "column":field, "row":0, "value":"2"
            }, content_type="application/json")
            self.assertEqual(response.status_code, 400)
            self.assertIn("связ" if table=="orders" else "ссыла", response.json()["error"])

    @patch("generation.deepseek._api_key", return_value="mock")
    @patch("generation.deepseek.requests.post")
    def test_web_provider(self,http,key):
        from .research import generation_context
        from generation.deepseek import Settings
        http.return_value.status_code=200
        http.return_value.json.side_effect=[
            {"choices":[{"message":{"content":s,"annotations":[{"url_citation":{"url":"https://example.org/article"}}]}}],"usage":{"total_tokens":12}}
            for s in ['{"web":"public query"}','Source text']]
        self.assertIn("https://example.org/article",generation_context("request", Settings()))
        self.assertIn({"type":"deepseek_web_search"},http.call_args.kwargs["json"]["tools"])

    @patch("jobs.research.generation_context",return_value="shared reference")
    @patch("generation.services.complete",side_effect=lambda messages,settings:answer(messages))
    def test_context_once_and_reused(self, model, web):
        from generation.services import generate_dataset
        from config_parser import parse_config
        config = parse_config(SCHEMA.replace("100","30")+"mcp: true\n")
        checkpoint = {}
        for _ in range(2):
            self.assertTrue(generate_dataset(config,checkpoint=checkpoint).success)
        web.assert_called_once()
        self.assertIn("shared reference",model.call_args.args[0][1]["content"])
        config["mcp"] = False
        generate_dataset(config,checkpoint=checkpoint)
        self.assertNotIn("shared reference",model.call_args.args[0][1]["content"])
        web.assert_called_once()

    def test_old_metadata_hidden(self):
        item = Dataset.objects.create(owner=self.user, state="complete", source="Wikipedia",
            schema=SCHEMA+"      source_url: {type: string}\n",
            data='{"customers":[{"id":1,"email":"a@example.com","source_url":"private"}]}')
        for suffix in ("","export/?format=json"):
            reply = self.client.get(f"/api/jobs/{item.pk}/"+suffix)
            self.assertEqual(reply.status_code,200)
            self.assertNotIn(b"source_url",reply.content)

    def test_links_from_search_without_annotations(self):
        from generation.deepseek import _cited_context
        from generation.validation import validate_batch
        from config_parser import parse_config
        url = "https://example.org/article"
        context = _cited_context("notes", {"server_tool_calls":[{"calls":[
            {"status":"completed","sources":[{"title":"Article","url":url}]}]}]})
        self.assertIn(url, context)
        columns = parse_config("version: 1\ntables: {items: {rows: 2, columns: {url: {type: string, nullable: true}}}}")["tables"]["items"]["columns"]
        rows,_ = validate_batch(json.dumps({"rows":[{"url":url},{"url":url+"-fake"}]}),
                                columns,2,0,{},{},source_urls={url})
        self.assertEqual(rows,[{"url":url},{"url":None}])

    @patch("jobs.schemas.deepseek.complete")
    def test_search_opt_in_and_manual_override(self, model):
        from .test_assistant import ADD
        from config_parser import parse_config
        for flag in (False, "true", 1):
            model.return_value = json.dumps({"mcp":flag,"operations":[ADD]})
            schema = self.post("schemas/assist/", {"text":"Тестовые книги"}).json()["yaml"]
            self.assertFalse(parse_config(schema).get("mcp"))
        model.return_value = json.dumps({"operations":[{"action":"set_rows","table":"books","value":2}]})
        edited = self.post("schemas/assist/", {"text":"Две строки","yaml":schema+"mcp: false\n"})
        self.assertIs(parse_config(edited.json()["yaml"])["mcp"], False)

    @patch("jobs.tasks.spare_generation_slot", return_value=nullcontext(False))
    @patch("generation.services.complete")
    @patch("jobs.research.generation_context")
    def test_sites_during_and_after_generation(self, research, model, slot):
        from generation.deepseek import _cited_context
        item = Dataset.objects.create(owner=self.user, schema=SCHEMA+"mcp: true\n",
                                      state="queued", total=100)
        def search(*args):
            return _cited_context("https://invented.example", {
                "annotations":[{"url_citation":{"url":"https://www.one.example/a"}}],
                "server_tool_calls":[{"calls":[{"status":"completed","sources":[
                    {"url":"https://one.example/b"},{"url":"https://two.example/c"},
                    {"url":"https://three.example/d"}]}]}]})
        research.side_effect = search
        snapshots = []
        def respond(messages, settings):
            item.refresh_from_db()
            snapshots.append(item.site_count)
            return answer(messages)
        model.side_effect = respond
        generate.run(str(item.pk))
        self.assertEqual(snapshots, [3]*4)
        result = self.client.get(f"/api/jobs/{item.pk}/").json()
        self.assertTrue(result["generated"])
        self.assertEqual(result["site_count"],3)

    @patch("jobs.views._available", return_value=False)
    def test_unavailable_worker_has_public_message(self, available):
        response = self.post("jobs/", {"background":True, "yaml":SCHEMA})
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["error"], "Сервис временно недоступен. Повторите позже.")
        self.assertFalse(Dataset.objects.exists())
