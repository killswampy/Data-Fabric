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
    bookmarked = models.BooleanField(default=False)
    archived = models.BooleanField(default=False)

    class Meta:
        ordering = ["-created"]
        indexes = [models.Index(fields=["owner", "-created"])]
