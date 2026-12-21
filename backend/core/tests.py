from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from shutil import which
from unittest import skipUnless
from uuid import uuid4

from django.test import SimpleTestCase, override_settings
from redis import Redis

from serve import local_redis
from .limits import Busy, SLOTS, generation_slot, limited


class RedisTests(SimpleTestCase):
    @override_settings(REDIS_URL="unix:///tmp/missing-" + uuid4().hex)
    def test_outage(self):
        self.assertEqual(self.client.post("/api/auth/login/", {}).status_code, 503)

    @skipUnless(which("redis-server"), "requires redis-server")
    def test_shared_limits(self):
        with local_redis() as url, override_settings(REDIS_URL=url), Redis.from_url(url) as db:
            self.assertFalse(limited("test", 1, 60))
            self.assertTrue(limited("test", 1, 60))
            self.assertGreater(db.ttl("datafabric:v1:test"), 0)
            db.zadd(SLOTS, {"1:expired": 1})
            with ExitStack() as stack:
                for user in range(10):
                    stack.enter_context(generation_slot(user))
                with self.assertRaises(Busy), generation_slot(10):
                    pass
            self.assertEqual(db.zcard(SLOTS), 0)
            with generation_slot(1):
                def compete(_):
                    with self.assertRaises(Busy), generation_slot(1):
                        pass
                with ThreadPoolExecutor(5) as pool:
                    list(pool.map(compete, range(10)))
                with generation_slot(11):
                    self.assertEqual(db.zcard(SLOTS), 2)
            self.assertEqual(db.zcard(SLOTS), 0)
