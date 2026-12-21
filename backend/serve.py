"""Run Waitress with a private Redis or an explicitly configured shared server."""
from contextlib import contextmanager
import os
import subprocess
from tempfile import TemporaryDirectory
import time

from redis import Redis, RedisError
from waitress import serve


@contextmanager
def local_redis():
    # Keep the socket path short on macOS. No TCP listener or persistent data.
    with TemporaryDirectory(dir="/tmp") as folder:
        socket = folder + "/redis.sock"
        process = subprocess.Popen([
            "redis-server", "--port", "0", "--unixsocket", socket,
            "--unixsocketperm", "700", "--dir", folder, "--save", "",
            "--appendonly", "no", "--loglevel", "warning",
        ])
        try:
            url = "unix://" + socket
            with Redis.from_url(url, socket_timeout=1) as db:
                for _ in range(100):
                    if process.poll() is not None:
                        raise RuntimeError("Redis failed to start")
                    try:
                        db.ping()
                        break
                    except RedisError:
                        time.sleep(0.05)
                else:
                    raise RuntimeError("Redis startup timed out")
            yield url
        finally:
            process.terminate()
            process.wait(timeout=5)


def run():
    from config.wsgi import application
    serve(application, host="127.0.0.1", port=8000, threads=16,
          max_request_body_size=1024 * 1024, channel_timeout=3600, expose_tracebacks=False)


if __name__ == "__main__":
    if "DATA_FABRIC_REDIS_URL" in os.environ:
        run()
    else:
        with local_redis() as address:
            os.environ["DATA_FABRIC_REDIS_URL"] = address
            run()
