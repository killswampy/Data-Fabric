import json
from contextlib import nullcontext
from threading import Barrier
from unittest.mock import patch

from django.contrib.auth.models import User
from django.test import TestCase, override_settings

from config_parser import parse_config
from core.limits import generation_slot, spare_generation_slot
from generation.budget import track_usage
from generation.services import generate_dataset
from users.models import TokenBudget


SCHEMA = """version: 1
tables:
  customers:
    rows: 100
    columns:
      id: {type: integer, primary_key: true, generation: {strategy: sequence, start: 1}}
      email: {type: string, unique: true}
"""


def answer(messages):
    task = json.loads(messages[1]["content"])
    rows = []
    for i in range(task["offset"] + 1, task["offset"] + task["count"] + 1):
        email_id = 1 if i in (26, 71, 72) else i
        rows.append({"id": i, "email": f"u{email_id}@example.com"})
    return json.dumps({"rows": rows})


@override_settings(REDIS_URL="")
class BatchTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("test-batches")
        self.budget = TokenBudget.objects.create(user=self.user, limit=100000)

    @patch("generation.deepseek._api_key", return_value="stub")
    @patch("generation.deepseek._send")
    def test_paired_batches_validate_in_order_and_charge_both(self, send, key):
        barrier = Barrier(2, timeout=3)

        def reply(messages, settings, token, maximum, receipt):
            barrier.wait()
            receipt["tokens"] = 123
            return answer(messages)

        send.side_effect = reply
        counts = []
        with generation_slot(self.user.id), track_usage() as usage:
            result = generate_dataset(parse_config(SCHEMA),
                                      progress=lambda n, phase="": counts.append(n),
                                      spare_slot=lambda: spare_generation_slot(self.user.id))
        self.assertTrue(result.success, result.errors)
        rows = result.tables["customers"]
        self.assertEqual([r["id"] for r in rows], list(range(1, 101)))
        self.assertEqual(len({r["email"] for r in rows}), 100)
        self.assertEqual(rows[70]["email"], "u171@example.com")
        self.assertEqual(sum(counts), 100)
        self.assertEqual(send.call_count, 4)
        self.budget.refresh_from_db()
        self.assertEqual((self.budget.used, self.budget.reserved, usage["tokens"]), (492, 0, 492))

    @patch("generation.services.complete", side_effect=lambda messages, settings: answer(messages))
    def test_busy_pool_uses_single_requests(self, complete):
        with patch("core.limits.MAX_ACTIVE", 2), generation_slot(self.user.id):
            result = generate_dataset(parse_config(SCHEMA),
                                      spare_slot=lambda: spare_generation_slot(self.user.id))
        self.assertTrue(result.success, result.errors)
        self.assertEqual(complete.call_count, 4)

    @patch("generation.deepseek._api_key", return_value="stub")
    @patch("generation.deepseek._send")
    def test_small_budget_falls_back_to_serial(self, send, key):
        self.budget.limit = 12000
        self.budget.save()
        send.side_effect = lambda messages, *args: answer(messages)
        with generation_slot(self.user.id):
            result = generate_dataset(parse_config(SCHEMA), spare_slot=lambda: nullcontext(True))
        self.assertTrue(result.success, result.errors)
        self.assertEqual(send.call_count, 4)
        self.budget.refresh_from_db()
        self.assertEqual(self.budget.reserved, 0)

    @patch("generation.services.complete")
    def test_allowed_addresses_are_not_rewritten(self, complete):
        schema = SCHEMA.replace("rows: 100", "rows: 2").replace(
            "unique: true", "unique: true, constraints: {allowed_values: [a@example.com, b@example.com]}")
        complete.side_effect = [
            json.dumps({"rows": [{"id": 1, "email": "a@example.com"}, {"id": 2, "email": address}]})
            for address in ("a@example.com", "b@example.com")
        ]
        result = generate_dataset(parse_config(schema))
        self.assertTrue(result.success, result.errors)
        self.assertEqual(complete.call_count, 2)
        self.assertEqual(result.tables["customers"][1]["email"], "b@example.com")
