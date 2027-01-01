import json
from uuid import uuid4

from django.contrib.auth.models import User
from django.core import mail
from django.test import TestCase, override_settings
from .models import Dataset


class WorkspaceTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("test@example.test", "test@example.test", "initial-test-password")
        self.client.force_login(self.user)

    def post(self, url, data):
        return self.client.post("/api/" + url, data, content_type="application/json")

    def test_conflict_and_ownership(self):
        url = f"drafts/{uuid4()}/"
        data = {"yaml": "incomplete:", "title": "Project", "revision": 0}
        self.assertEqual(self.post(url, data).status_code, 201)
        self.assertEqual(self.post(url, data).status_code, 409)
        data["revision"] = 1
        self.assertEqual(self.post(url, data).json()["revision"], 2)
        self.assertEqual(len(self.client.get("/api/jobs/?section=projects").json()["items"]), 1)
        self.assertFalse(self.client.get("/api/jobs/").json()["items"])
        self.client.force_login(User.objects.create_user("another"))
        data.update(revision=2, title="Other")
        self.assertEqual(self.post(url, data).status_code, 409)
        self.assertFalse(self.client.get("/api/jobs/?section=projects").json()["items"])
        self.assertEqual(Dataset.objects.get().title, "Project")

    def test_selected_changes(self):
        source = "version: 1\ntables: {orders: {rows: 2, columns: {id: {type: integer}}}}"
        change = {"table": "orders", "action": "set_rows", "value": 4}
        data = {"yaml": source, "operations": [json.dumps(change)]}
        self.assertIn("rows: 4", self.post("schemas/select/", data).json()["yaml"])
        change["value"] = -1
        data["operations"] = [json.dumps(change)]
        self.assertEqual(self.post("schemas/select/", data).status_code, 400)

    @override_settings(EMAIL_VERIFICATION=True, EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_reset_once(self):
        self.client.logout()
        data = {"email": self.user.email}
        url = "auth/password/reset/"
        self.assertEqual(self.post(url, data).status_code, 200)
        data.update(token=mail.outbox[0].body.split()[-1], password="new-testing-passphrase-420")
        self.assertEqual(self.post(url, data).status_code, 200)
        self.assertEqual(self.post(url, data).status_code, 400)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(data["password"]))

    def test_admin_stats(self):
        self.client.force_login(User.objects.create_superuser("staff"))
        self.assertContains(self.client.get("/admin/users/visit/"), "Расход токенов")

    def test_draft_favorite_can_be_toggled(self):
        item = Dataset.objects.create(owner=self.user, state="draft", title="Example", schema="tables: {}")
        for marked in (True, False):
            result = self.client.patch(f"/api/jobs/{item.pk}/", {"bookmarked": marked},
                                       content_type="application/json")
            self.assertEqual(result.status_code, 200)
            projects = self.client.get("/api/jobs/?section=projects").json()["items"]
            self.assertEqual(projects[0]["bookmarked"], marked)
            favorites = self.client.get("/api/jobs/?section=bookmarks").json()["items"]
            self.assertEqual(len(favorites), int(marked))

    def test_scoped_lists(self):
        for state in ("draft", "saved", "complete", "failed"):
            for archived in (False, True):
                Dataset.objects.create(owner=self.user, state=state, archived=archived,
                                       bookmarked=state in ("draft", "complete"), title=state)
        for scope, states in [("projects", ["draft", "saved"]), ("history", ["complete", "failed"])]:
            for section in ("history", "bookmarks", "archive"):
                rows = self.client.get("/api/jobs/", {"scope": scope, "section": section}).json()["items"]
                expected = states[:1] if section == "bookmarks" else states
                self.assertCountEqual([row["state"] for row in rows], expected)
                self.assertTrue(all(row["archived"] == (section == "archive") for row in rows))

    def test_visit_only_deletable_with_account(self):
        from django.utils import timezone
        from users.models import Visit
        now = timezone.now()
        visit = Visit.objects.create(user=self.user, day=now.date(), visitor="test",
                                     ip="127.0.0.1", first_seen=now, last_seen=now)
        self.client.force_login(User.objects.create_superuser("operator"))
        self.assertEqual(self.client.post(f"/admin/users/visit/{visit.pk}/delete/",
                                          {"post": "yes"}).status_code, 403)
        self.assertTrue(Visit.objects.filter(pk=visit.pk).exists())
        response = self.client.post(f"/admin/auth/user/{self.user.pk}/delete/", {"post": "yes"})
        self.assertEqual(response.status_code, 302)
        self.assertFalse(Visit.objects.filter(pk=visit.pk).exists())
        self.assertFalse(User.objects.filter(pk=self.user.pk).exists())
