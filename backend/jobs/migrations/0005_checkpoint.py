from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("jobs", "0004_workspace")]
    operations = [
        migrations.AddField("dataset", "checkpoint", models.TextField(default="")),
        migrations.AddField("dataset", "source", models.CharField(max_length=100, default="")),
    ]
