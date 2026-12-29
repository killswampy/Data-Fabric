from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core.cache import caches
from django.test import Client, TestCase, override_settings
from redis import RedisError

from .protection import DEVICE_COOKIE, fingerprint, verified


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class LoginProtectionTests(TestCase):
    api = "/api/auth/login/"
    admin = "/admin/login/"
    password = "test-passphrase-2026!"

    def setUp(self):
        self.name = uuid4().hex + "@example.org"
        self.bad = {"username": self.name, "password": "incorrect"}
        self.good = {"username": self.name, "password": self.password}
        self.key = "account:" + fingerprint(self.name)
        self.store = caches["login"]
        get_user_model().objects.create_superuser(self.name, self.name, self.password)

    @patch("users.protection.verified", return_value=True)
    def test_progressive_delays_shared_between_admin_and_api(self, checked):
        for count in range(1, 16):
            path = self.admin if count % 2 else self.api
            result = self.client.post(path, self.bad)
            seconds = {5: 60, 10: 900, 15: 3600}.get(count)
            if not seconds:
                self.assertEqual(result.status_code, 200 if path == self.admin else 400)
                continue
            self.assertEqual(result.status_code, 429)
            self.assertEqual(result["Retry-After"], str(seconds))
            if path == self.admin:
                self.assertContains(result, "deadline", status_code=429)
            else:
                self.assertIn("captcha", result.json())
            prior = self.store.get(self.key)
            with patch("django.contrib.auth.forms.authenticate") as authenticate:
                blocked = Client().post(self.api, {"email": self.name.upper(), "password": self.password},
                                        REMOTE_ADDR="192.0.2.10")
                self.assertEqual(blocked.status_code, 429)
                authenticate.assert_not_called()
            self.assertEqual(prior, self.store.get(self.key))
            self.store.set(self.key, (count, 0), 120)
        response = self.client.post(self.admin, self.good)
        self.assertEqual(response.status_code, 302)
        self.assertIn(DEVICE_COOKIE, response.cookies)
        self.assertIsNone(self.store.get(self.key))
        self.assertEqual(self.client.get("/admin/").status_code, 200)

    def test_challenge_and_safe_logs(self):
        with self.assertLogs("django.security.login") as logs:
            for _ in range(3):
                response = self.client.post(self.api, self.bad)
        self.assertNotIn(self.name, str(logs.output))
        self.assertNotIn("incorrect", str(logs.output))
        captcha = response.json()["captcha"]
        with patch("django.contrib.auth.forms.authenticate") as authenticate:
            response = self.client.post(self.admin, self.good)
            self.assertContains(response, 'name="captcha_token"')
            self.assertContains(response, 'form="login-form"')
            response = self.client.post(self.api, dict(self.good, captcha_token=captcha["token"],
                                                       captcha_answer="wrong"))
            self.assertEqual(response.status_code, 400)
            authenticate.assert_not_called()
        self.assertIsNone(self.store.get("captcha:" + captcha["token"]))
        self.assertEqual(self.store.get(self.key)[0], 3)

    def test_single_use_and_binding(self):
        token = uuid4().hex
        self.store.set("captcha:" + token, ("binding", "fixture"), 30)
        data = {"captcha_token": token, "captcha_answer": "fixture"}
        self.assertFalse(verified(self.store, "other", data))
        self.assertTrue(verified(self.store, "binding", data))
        self.assertFalse(verified(self.store, "binding", data))

    def test_known_browser_still_needs_password_and_has_separate_limit(self):
        response = self.client.post(self.api, self.good)
        self.assertTrue(response.cookies[DEVICE_COOKIE]["httponly"])
        self.client.post("/api/auth/logout/")
        self.store.set(self.key, (5, 9999999999), 60)
        stranger = Client()
        stranger.cookies[DEVICE_COOKIE] = "invalid"
        self.assertEqual(stranger.post(self.api, self.good).status_code, 429)
        self.assertEqual(self.client.post(self.api, self.bad).status_code, 400)
        self.assertEqual(self.client.post(self.api, self.good).status_code, 200)
        self.assertIsNone(self.store.get(self.key))

    def test_staff_checks_and_csrf(self):
        get_user_model().objects.filter(username=self.name).update(is_staff=False)
        self.assertEqual(Client(enforce_csrf_checks=True).post(self.admin, self.good).status_code, 403)
        self.assertIsNone(self.store.get(self.key))
        self.assertEqual(self.client.post(self.admin, self.good).status_code, 200)
        self.assertEqual(self.store.get(self.key)[0], 1)
        self.assertEqual(self.client.get("/admin/").status_code, 302)

    def test_shared_ip_budget(self):
        with patch("users.protection.limited", return_value=True) as limit:
            result = self.client.post(self.admin, self.good, HTTP_X_FORWARDED_FOR="192.0.2.50")
            limit.assert_called_once_with("auth:127.0.0.1", 60, 60)
            self.assertEqual(result.status_code, 429)
        with patch("users.protection.limited", return_value=True):
            result = self.client.post(self.api, self.good)
            self.assertEqual(result["Retry-After"], "60")

    @patch("users.protection.serialized", side_effect=RedisError)
    def test_storage_failure_is_closed(self, lock):
        for path in (self.api, self.admin):
            self.assertEqual(self.client.post(path, self.good).status_code, 503)
        self.assertNotIn("_auth_user_id", self.client.session)
