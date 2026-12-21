"""Exercise concurrent uploads through Django's threaded HTTP server."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from threading import Barrier, Event
from unittest import skipUnless
from unittest.mock import patch

import requests
from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import Client, LiveServerTestCase


class ConcurrentGenerationTests(LiveServerTestCase):
    host = "127.0.0.1"

    def session_cookie(self, username):
        client = Client()
        client.force_login(get_user_model().objects.create_user(username))
        name = settings.SESSION_COOKIE_NAME
        return {name: client.cookies[name].value}

    def download(self, cookie, start, with_errors=False):
        schema = f"""version: 1
tables:
  sample:
    rows: 26
    columns:
      id: {{type: integer, primary_key: true, generation: {{strategy: sequence, start: {start}}}}}
"""
        if with_errors:
            schema += "      age: {type: integer, constraints: {min: 18}, errors: {percent: 50}}\n"
        content = self.upload(cookie, schema)
        with TemporaryDirectory() as directory:
            path = Path(directory) / "dataset.sqlite3"
            path.write_bytes(content)
            with closing(sqlite3.connect(path)) as db:
                ids = [row[0] for row in db.execute("SELECT id FROM sample ORDER BY id")]
                self.assertEqual(ids, list(range(start, start + 26)))
                if with_errors:
                    self.assertEqual(db.execute(
                        "SELECT COUNT(*), SUM(age=?), SUM(age=30) FROM sample", (-start,)
                    ).fetchone(), (26, 13, 13))

    def upload(self, cookie, schema, timeout=15):
        url = self.live_server_url + "/api/generations/"
        with requests.Session() as session:
            session.trust_env = False
            session.cookies.update(cookie)
            token = session.get(url, timeout=5).json()["csrfToken"]
            response = session.post(url, files={"file": ("config.yaml", schema)},
                                    headers={"X-CSRFToken": token}, timeout=timeout)
            self.assertEqual(response.status_code, 200, response.content[:200])
            return response.content

    def test_second_user_downloads_while_first_waits_for_model(self):
        first = self.session_cookie("first")
        second = self.session_cookie("second")
        waiting = Event()
        release = Event()

        def complete(messages, settings):
            task = json.loads(messages[1]["content"])
            start = task["definition"]["columns"]["id"]["generation"]["start"]
            if start == 1 and task["offset"] == 0:
                waiting.set()
                if not release.wait(12):
                    raise AssertionError("First generation was never released")
            base = start + task["offset"]
            return json.dumps({"rows": [{"id": base + i} for i in range(task["count"])]})

        with patch("generation.services.complete", new=complete), ThreadPoolExecutor(2) as pool:
            slow = pool.submit(self.download, first, 1)
            try:
                self.assertTrue(waiting.wait(5))
                pool.submit(self.download, second, 101).result(timeout=5)
                self.assertFalse(slow.done())
            finally:
                release.set()
            slow.result(timeout=5)

    def test_ten_sessions_overlap_during_model_edits(self):
        cookies = [self.session_cookie(f"user{i}") for i in range(10)]
        simultaneous = Barrier(10, timeout=10)

        def complete(messages, settings):
            task = json.loads(messages[1]["content"])
            start = task["definition"]["columns"]["id"]["generation"]["start"]
            if "targets" in task:
                simultaneous.wait()
                return json.dumps({"edits": [
                    {"index": t["index"], "column": "age", "value": -start}
                    for t in task["targets"]
                ]})
            return json.dumps({"rows": [{"id": start + task["offset"] + i, "age": 30}
                                        for i in range(task["count"])]})

        with patch("generation.services.complete", new=complete), ThreadPoolExecutor(10) as pool:
            jobs = [pool.submit(self.download, cookie, i * 100 + 1, True)
                    for i, cookie in enumerate(cookies)]
            for job in jobs:
                job.result(timeout=20)

    @skipUnless(os.getenv("RUN_DEEPSEEK_PARALLEL") == "1", "paid parallel DeepSeek test")
    def test_five_live_sessions(self):
        cookies = [self.session_cookie(f"live{i}") for i in range(5)]
        ready = Barrier(5, timeout=10)

        def run(cookie, start):
            schema = f"""version: 1
error_seed: {start}
tables:
  sample:
    rows: 4
    columns:
      id: {{type: integer, primary_key: true, generation: {{strategy: sequence, start: {start}}}}}
      age:
        type: integer
        constraints: {{min: 18, max: 100}}
        description: Возраст взрослого. В ошибочных строках возраст от 10 до 17 лет.
        errors: {{percent: 25}}
"""
            ready.wait()
            content = self.upload(cookie, schema, timeout=180)
            with TemporaryDirectory() as directory:
                path = Path(directory) / "live.sqlite3"
                path.write_bytes(content)
                with closing(sqlite3.connect(path)) as db:
                    self.assertEqual(db.execute("""
                        SELECT count(*), min(id), max(id), sum(age BETWEEN 10 AND 17),
                               sum(age BETWEEN 18 AND 100) FROM sample
                    """).fetchone(), (4, start, start + 3, 1, 3))

        with ThreadPoolExecutor(5) as pool:
            jobs = [pool.submit(run, cookie, 100 * i + 1) for i, cookie in enumerate(cookies)]
            for job in jobs:
                job.result(timeout=190)

    def test_ten_sessions_save_and_read_private_datasets(self):
        cookies = [self.session_cookie(f"site{i}") for i in range(10)]
        together = Barrier(10, timeout=12)
        saved = Barrier(10, timeout=12)

        def complete(messages, settings):
            task = json.loads(messages[1]["content"])
            start = task["definition"]["columns"]["id"]["generation"]["start"]
            together.wait()
            return json.dumps({"rows": [{"id": start}]})

        def generate(cookie, start):
            schema = f"""version: 1
tables:
  sample:
    rows: 1
    columns:
      id: {{type: integer, primary_key: true, generation: {{strategy: sequence, start: {start}}}}}
"""
            with requests.Session() as session:
                session.trust_env = False
                session.cookies.update(cookie)
                url = self.live_server_url + "/api/"
                token = session.get(url + "auth/me/", timeout=8).json()["csrfToken"]
                response = session.post(url+"jobs/", json={"yaml": schema},
                                        headers={"X-CSRFToken": token}, timeout=25)
                self.assertEqual(response.status_code, 201, response.content[:200])
                item = response.json()
                self.assertEqual(item["tables"]["sample"]["rows"], [[str(start)]])
                saved.wait()
                history = session.get(url+"jobs/", timeout=8).json()["items"]
                self.assertEqual([entry["id"] for entry in history], [item["id"]])
                export = session.get(url+"jobs/"+item["id"]+"/export/?format=json", timeout=8)
                self.assertEqual(export.json(), {"sample": [{"id": start}]})

        with patch("generation.services.complete", new=complete), ThreadPoolExecutor(10) as pool:
            jobs = [pool.submit(generate, cookie, i+1) for i, cookie in enumerate(cookies)]
            for job in jobs:
                job.result(timeout=40)
