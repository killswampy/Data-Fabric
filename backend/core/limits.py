"""Shared Redis limits, with process-local mode for standalone Django."""
from contextlib import contextmanager
from functools import lru_cache
import logging
from threading import Event, Lock, Thread
from uuid import uuid4

from django.conf import settings
from django.core.cache import cache
from redis import Redis, RedisError

logger = logging.getLogger(__name__)
MAX_ACTIVE = 10
LEASE_SECONDS = 120
SLOTS = "datafabric:v1:active"


class Busy(Exception):
    pass


class Unavailable(Exception):
    pass


@lru_cache(maxsize=1)
def client(url):
    return Redis.from_url(url, socket_timeout=2, socket_connect_timeout=2)


_COUNT = """
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return n
"""


def limited(key, maximum, seconds):
    if settings.REDIS_URL:
        try:
            db = client(settings.REDIS_URL)
            return db.eval(_COUNT, 1, "datafabric:v1:" + key, seconds) > maximum
        except RedisError as exc:
            raise Unavailable from exc
    if cache.add(key, 1, seconds):
        return False
    try:
        return cache.incr(key) > maximum
    except ValueError:
        return False


# One atomic operation on a set of at most MAX_ACTIVE leases.
_ACQUIRE = """
local now = tonumber(redis.call('TIME')[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now)
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then return 0 end
for _, member in ipairs(redis.call('ZRANGE', KEYS[1], 0, -1)) do
    if string.sub(member, 1, #ARGV[1]) == ARGV[1] then return 0 end
end
redis.call('ZADD', KEYS[1], now + ARGV[4], ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[4])
return 1
"""
_RENEW = """
local now = tonumber(redis.call('TIME')[1])
local expiry = redis.call('ZSCORE', KEYS[1], ARGV[1])
if not expiry or tonumber(expiry) <= now then return 0 end
redis.call('ZADD', KEYS[1], now + ARGV[2], ARGV[1])
redis.call('EXPIRE', KEYS[1], ARGV[2])
return 1
"""


def _renew(db, token, stop):
    while not stop.wait(LEASE_SECONDS / 3):
        try:
            if not db.eval(_RENEW, 1, SLOTS, token, LEASE_SECONDS):
                logger.warning("Generation lease expired")
                return
        except RedisError:
            logger.warning("Could not renew generation lease")


_lock = Lock()
_active = set()


@contextmanager
def generation_slot(user_id):
    from generation.budget import owner
    token = owner.set(user_id)
    try:
        with _slot(user_id):
            yield
    finally:
        owner.reset(token)


@contextmanager
def _slot(user_id, maximum=MAX_ACTIVE):
    if not settings.REDIS_URL:
        with _lock:
            if user_id in _active or len(_active) >= maximum:
                raise Busy
            _active.add(user_id)
        try:
            yield
        finally:
            with _lock:
                _active.discard(user_id)
        return

    db = client(settings.REDIS_URL)
    prefix = f"{user_id}:"
    token = prefix + uuid4().hex
    try:
        if not db.eval(_ACQUIRE, 1, SLOTS, prefix, token, maximum, LEASE_SECONDS):
            raise Busy
    except RedisError as exc:
        raise Unavailable from exc
    stop = Event()
    try:
        Thread(target=_renew, args=(db, token, stop), daemon=True).start()
        yield
    finally:
        stop.set()
        try:
            db.zrem(SLOTS, token)
        except RedisError:
            logger.warning("Could not release generation lease, waiting for expiry")

@contextmanager
def spare_generation_slot(user_id):
    """Leave half the pool available to regular requests. Never wait for a spare."""
    from contextlib import ExitStack
    with ExitStack() as stack:
        try:
            stack.enter_context(_slot(f"extra-{user_id}", MAX_ACTIVE // 2))
        except (Busy, Unavailable):
            yield False
        else:
            yield True
