"""Celery transports only dataset IDs. SQLite holds status and results."""
import os

from celery import Celery

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
url = os.environ.get("DATA_FABRIC_REDIS_URL", "")
if url.startswith("unix://"):
    url = url.replace("unix://", "redis+socket://", 1)
app = Celery("datafabric", broker=url or "memory://", include=["jobs.tasks"])
app.conf.update(
    task_default_queue="datafabric.generation",
    task_ignore_result=True,
    worker_prefetch_multiplier=1,
    task_publish_retry=False,
    broker_transport_options={"socket_connect_timeout": 2, "socket_timeout": 3, "max_retries": 0},
    accept_content=["json"],
)
