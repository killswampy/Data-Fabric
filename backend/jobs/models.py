import uuid

from django.conf import settings
from django.db import models


class Dataset(models.Model):
    """Owner-scoped snapshots of saved schemas and completed generations."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    created = models.DateTimeField(auto_now_add=True)
    title = models.CharField(max_length=180)
    schema = models.TextField()
    data = models.TextField(null=True)
    checkpoint = models.TextField(default="")
    source = models.CharField(max_length=100, default="")
    bookmarked = models.BooleanField(default=False)
    archived = models.BooleanField(default=False)

    revision = models.PositiveIntegerField(default=0)
    table_count = models.PositiveIntegerField(default=0)
    byte_size = models.PositiveBigIntegerField(default=0)
    tokens = models.PositiveBigIntegerField(default=0)
    state = models.CharField(max_length=16, default="saved")
    site_count = models.PositiveIntegerField(default=0)
    phase = models.TextField(blank=True)
    done = models.PositiveIntegerField(default=0)
    total = models.PositiveIntegerField(default=0)
    error = models.TextField(blank=True)
    updated = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["owner"], condition=models.Q(state__in=["queued", "running"]),
                                    name="one_pending_generation")
        ]
        ordering = ["-created"]
        indexes = [models.Index(fields=["owner", "-created"])]


class DailyUsage(models.Model):
    day = models.DateField(primary_key=True)
    tokens = models.PositiveBigIntegerField(default=0)
