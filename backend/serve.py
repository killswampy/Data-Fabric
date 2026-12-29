"""Run Waitress with a private Redis or an explicitly configured shared server."""
from contextlib import contextmanager
import os
import subprocess
import sys
import signal
from pathlib import Path
from tempfile import TemporaryDirectory
import time

from redis import Redis, RedisError
from waitress import create_server


@contextmanager
def local_redis():
    # Keep the socket path short on macOS. No TCP listener or persistent data.
    with TemporaryDirectory(dir="/tmp") as folder:
        socket = folder + "/redis.sock"
        process = subprocess.Popen([
            "redis-server", "--port", "0", "--unixsocket", socket,
            "--unixsocketperm", "700", "--dir", folder, "--save", "",
            "--appendonly", "no", "--loglevel", "warning",
        ], start_new_session=True)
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


def run(private=False):
    from config.wsgi import application
    from django.conf import settings
    from django.core.management import call_command
    from jobs.models import Dataset

    proxy = os.environ.get("DATA_FABRIC_TRUSTED_PROXY")
    proxy_options = {}
    if proxy:
        from ipaddress import ip_address
        proxy_options = dict(trusted_proxy=str(ip_address(proxy)), trusted_proxy_count=1,
                             trusted_proxy_headers={"x-forwarded-for", "x-forwarded-proto"})
    server = create_server(application, host=os.environ.get("DATA_FABRIC_HOST", "127.0.0.1"), port=8000, threads=16,
                           max_request_body_size=1024 * 1024, channel_timeout=3600, expose_tracebacks=False, **proxy_options)
    call_command("migrate", interactive=False, verbosity=0)
    worker = None
    if settings.REDIS_URL:
        worker = subprocess.Popen([
            sys.executable, "-m", "celery", "-A", "config.queue:app", "worker",
            "-P", "threads", "-c", "10", "--without-gossip", "--without-mingle",
            "--without-heartbeat", "-l", "WARNING",
        ], cwd=Path(__file__).resolve().parent, start_new_session=True)
        settings.GENERATION_WORKER = worker
    try:
        print("Serving on http://127.0.0.1:8000", flush=True)
        server.run()
    finally:
        if worker:
            worker.terminate()
            if private:
                Dataset.objects.filter(state__in=("running", "queued")).update(
                    state="failed", error="Локальный сервер остановлен. Запустите генерацию повторно.")
            worker.wait()



if __name__ == "__main__":
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    if "DATA_FABRIC_REDIS_URL" in os.environ:
        run()
    else:
        with local_redis() as address:
            os.environ["DATA_FABRIC_REDIS_URL"] = address
            run(private=True)
