"""One reservation per owner, covering a single request or a pair of batches."""
from contextlib import contextmanager
from contextvars import ContextVar
from urllib.parse import urlsplit

usage = ContextVar("usage", default=None)


def record_sites(urls):
    """Count distinct result hosts, never query text or links in generated data."""
    counts = usage.get()
    if counts is None:
        return
    hosts = set()
    for url in urls:
        try:
            parsed = urlsplit(url)
            if parsed.scheme in ("https", "http") and parsed.hostname:
                hosts.add(parsed.hostname.removeprefix("www.").rstrip("."))
        except ValueError:
            continue
    counts["site_count"] = len(hosts)


@contextmanager
def track_usage():
    counts = {"tokens": 0}
    token = usage.set(counts)
    try:
        yield counts
    finally:
        usage.reset(token)


owner = ContextVar("generation_owner", default=None)


class QuotaExceeded(Exception):
    pass


@contextmanager
def account_for(messages, settings):
    if owner.get() is None:  # standalone generator without Django
        yield settings.max_tokens, {}
        return

    from django.db.models import F
    from users.models import TokenBudget

    budget, _ = TokenBudget.objects.get_or_create(user_id=owner.get())
    # Reserve conservatively in UTF-8 bytes plus chat framing. Reconcile from usage
    # even when the response is rejected by validation and the batch is retried.
    prompt = 32 + sum(len(m["content"].encode("utf-8")) + 16 for m in messages)
    available = budget.effective_limit() - budget.used
    maximum = min(settings.max_tokens, available - prompt)
    if maximum < 1:
        raise QuotaExceeded("Недостаточно токенов для запроса. Обратитесь к администратору.")
    row = TokenBudget.objects.filter(pk=budget.pk)
    row.update(reserved=prompt + maximum)
    receipt = {}
    try:
        yield maximum, receipt
    finally:
        count = receipt.get("tokens", 0)
        row.update(used=F("used") + count, reserved=0)
        if count:
            from django.utils import timezone
            from jobs.models import DailyUsage
            if usage.get() is not None:
                usage.get()["tokens"] += count
            day = timezone.localdate()
            DailyUsage.objects.get_or_create(day=day)
            DailyUsage.objects.filter(day=day).update(tokens=F("tokens") + count)
