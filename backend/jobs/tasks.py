import logging
from datetime import timedelta

import simplejson as json
from django.utils import timezone

from config.queue import app
from core.limits import Busy, Unavailable, generation_slot
from generation.services import generate_dataset
from generation.budget import QuotaExceeded, track_usage
from .models import Dataset
from generation.schema_input import checked_schema

ACTIVE = ("queued", "running")
logger = logging.getLogger(__name__)


def expire_stale():
    now = timezone.now()
    for state, minutes in (("running", 30), ("queued", 120)):
        Dataset.objects.filter(state=state, updated__lt=now - timedelta(minutes=minutes)).update(
            state="failed", error="Задание прервано. Запустите генерацию повторно.")


class Cancelled(Exception):
    pass


@app.task(bind=True, max_retries=None)
def generate(self, pk):
    queued = Dataset.objects.filter(pk=pk, state="queued")
    item = queued.first()
    if not item:
        return
    running = Dataset.objects.filter(pk=pk, state="running")
    done = 0

    def progress(count, phase=""):
        nonlocal done
        done += count
        if not running.update(done=done, phase=phase, updated=timezone.now()):
            raise Cancelled

    try:
        with generation_slot(item.owner_id):
            if not queued.update(state="running", updated=timezone.now()):
                return
            with track_usage() as usage:
                try:
                    result = generate_dataset(checked_schema(item.schema), progress=progress)
                finally:
                    Dataset.objects.filter(pk=pk).update(tokens=usage["tokens"])
            if result.success:
                data = json.dumps(result.tables, ensure_ascii=False, allow_nan=False)
                running.update(state="complete", data=data, byte_size=len(data.encode()),
                               updated=timezone.now())
            else:
                running.update(state="failed", error=result.errors[0][:500])
    except QuotaExceeded as exc:
        running.update(state="failed", error=str(exc))
    except Cancelled:
        return
    except (Busy, Unavailable):
        if self.request.retries >= 360:
            queued.update(state="failed", error="Истекло время ожидания свободного места.")
            return
        raise self.retry(countdown=5)
    except Exception:
        logger.exception("Generation failed for %s", pk)
        running.update(state="failed", error="Не удалось создать набор. Повторите попытку.")
