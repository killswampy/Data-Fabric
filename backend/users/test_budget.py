import os
from unittest.mock import Mock, patch

from django.contrib.auth import get_user_model
from django.test import TestCase

from core.limits import generation_slot
from generation.deepseek import Settings, complete
from generation.exceptions import ProviderError
from jobs.models import Dataset
from jobs.tasks import generate
from .models import TokenBudget, TokenPolicy


@patch.dict(os.environ, {"DEEPSEEK_API_KEY": "fixture"})
@patch("generation.deepseek.requests.post")
class BudgetTests(TestCase):
    schema = "version: 1\ntables: {sample: {rows: 1, columns: {id: {type: integer}}}}"

    def setUp(self):
        self.user = get_user_model().objects.create_superuser("owner", password="fixture")
        self.client.force_login(self.user)

    def test_usage_and_limit_edit(self, post):
        post.return_value = Mock(status_code=200)
        post.return_value.json.return_value = {"usage": {"total_tokens": 311},
            "choices": [{"message": {"content": "ok"}}]}
        stale = TokenBudget.objects.create(user=self.user, limit=5000)
        with generation_slot(self.user.pk):
            complete([{"content": "test"}], Settings())
        self.assertLess(post.call_args.kwargs["json"]["max_tokens"], 5000)
        stale.limit = 8000
        stale.save()
        stale.refresh_from_db()
        self.assertEqual((stale.used, stale.reserved, stale.limit), (311, 0, 8000))
        page = self.client.get(f"/admin/auth/user/{self.user.pk}/change/")
        self.assertContains(page, 'name="token_budget-0-limit"')
        self.assertEqual(self.client.get("/admin/users/tokenpolicy/1/change/").status_code, 200)

    def test_zero_default_and_worker(self, post):
        TokenPolicy.objects.filter(pk=1).update(default_limit=0)
        response = self.client.post("/api/jobs/", {"yaml": self.schema}, content_type="application/json")
        self.assertEqual(response.status_code, 429)
        item = Dataset.objects.create(owner=self.user, schema=self.schema, state="queued")
        generate.run(item.pk)
        item.refresh_from_db()
        self.assertEqual(item.state, "failed")
        self.assertIn("токенов", item.error)
        post.assert_not_called()

    def test_charge_truncated_response(self, post):
        post.return_value = Mock(status_code=200)
        post.return_value.json.return_value = {"usage": {"total_tokens": 100},
                                               "choices": [{"finish_reason": "length"}]}
        with generation_slot(self.user.pk), self.assertRaises((ValueError, ProviderError)):
            complete([], Settings())
        self.assertEqual(self.user.token_budget.used, 100)

    def test_change_limits_in_admin(self, post):
        path = "/admin/users/tokenpolicy/1/change/"
        self.assertEqual(self.client.post(path, {"default_limit": "75000", "_save": "Save"}).status_code, 302)
        member = get_user_model().objects.create_user("member")
        self.assertEqual(TokenBudget(user=member).effective_limit(), 75000)
        data = {"username": member.username, "is_active": "on", "date_joined_0": "2026-12-01",
                "date_joined_1": "12:00:00", "token_budget-TOTAL_FORMS": "1",
                "token_budget-INITIAL_FORMS": "0", "token_budget-0-limit": "42500",
                "token_budget-0-user": member.pk, "_save": "Save"}
        url = f"/admin/auth/user/{member.pk}/change/"
        self.assertEqual(self.client.post(url, data).status_code, 302)
        self.assertEqual(TokenBudget.objects.get(user=member).effective_limit(), 42500)
        self.assertEqual(TokenBudget(user=self.user).effective_limit(), 75000)
        post.assert_not_called()
