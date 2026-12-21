from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase


class SessionTests(TestCase):
    password = "mC-93zWqX.71"
    signup = {"username": "student", "password1": password, "password2": password}

    def setUp(self):
        self.client = Client(enforce_csrf_checks=True)
        session = self.client.get("/api/auth/me/").json()
        self.assertIsNone(session["user"])
        self.token = session["csrfToken"]

    def post(self, action, data):
        response = self.client.post(f"/api/auth/{action}/", data, content_type="application/json",
                                    HTTP_X_CSRFTOKEN=self.token)
        if response.status_code < 300:
            self.token = response.json()["csrfToken"]
        return response

    @patch("generation.services.complete", return_value='{"rows":[{"id":7}]}')
    def test_registration_generation_logout_login(self, model):
        old_token = self.token
        response = self.post("register", dict(self.signup, is_staff="1", is_superuser="1"))
        self.assertEqual(response.status_code, 201)
        user = get_user_model().objects.get()
        self.assertTrue(user.check_password(self.password))
        self.assertFalse(user.is_staff or user.is_superuser)
        public = {"id": user.pk, "username": "student"}
        self.assertEqual(response.json()["user"], public)
        self.assertEqual(self.client.get("/api/auth/me/").json()["user"], public)
        self.assertIsNone(Client().get("/api/auth/me/").json()["user"])
        self.assertEqual(self.client.post("/api/auth/logout/", HTTP_X_CSRFTOKEN=old_token).status_code, 403)

        schema = b"version: 1\ntables: {sample: {rows: 1, columns: {id: {type: integer}}}}"
        result = self.client.post("/api/generations/", {"file": SimpleUploadedFile("test.yaml", schema)},
                                  HTTP_X_CSRFTOKEN=self.token)
        self.assertEqual(result.status_code, 200)
        self.assertTrue(result.content.startswith(b"SQLite format 3"))
        model.assert_called_once()
        self.assertIsNone(self.post("logout", {}).json()["user"])
        self.assertEqual(self.client.post("/api/generations/", HTTP_X_CSRFTOKEN=self.token).status_code, 401)
        self.assertEqual(self.post("register", self.signup).status_code, 400)
        self.assertEqual(self.post("login", {"username": "student", "password": "bad"}).status_code, 400)
        login = self.post("login", {"username": "student", "password": self.password})
        self.assertEqual(login.json()["user"], public)

    def test_validation_and_csrf(self):
        for action in ("register", "login", "logout", "password/change"):
            url = f"/api/auth/{action}/"
            self.assertEqual(self.client.get(url).status_code, 405)
            self.assertEqual(self.client.post(url, self.signup).status_code, 403)
        for data in ([], {"username": 1}, dict(self.signup, password2="wrong"),
                     dict(self.signup, password1="123", password2="123")):
            self.assertEqual(self.post("register", data).status_code, 400)
        self.assertFalse(get_user_model().objects.exists())

    def test_password_change(self):
        new = "Yk4.gpm7q9S!"
        data = {"old_password": self.password, "new_password1": new, "new_password2": new}
        self.assertEqual(self.post("password/change", data).status_code, 401)
        self.post("register", self.signup)
        self.assertEqual(self.post("password/change", dict(data, old_password="bad")).status_code, 400)
        self.assertEqual(self.post("password/change", data).status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me/").json()["user"]["username"], "student")
        self.post("logout", {})
        self.assertEqual(self.post("login", {"username": "student", "password": self.password}).status_code, 400)
        self.assertEqual(self.post("login", {"username": "student", "password": new}).status_code, 200)
