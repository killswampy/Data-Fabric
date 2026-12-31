from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("jobs", "0003_progress_phase")]
    operations = [
        migrations.AddField("dataset", "revision", models.PositiveIntegerField(default=0)),
        migrations.AddField("dataset", "table_count", models.PositiveIntegerField(default=0)),
        migrations.AddField("dataset", "byte_size", models.PositiveBigIntegerField(default=0)),
        migrations.AddField("dataset", "tokens", models.PositiveBigIntegerField(default=0)),
        migrations.CreateModel(name="DailyUsage", fields=[
            ("day", models.DateField(primary_key=True, serialize=False)),
            ("tokens", models.PositiveBigIntegerField(default=0)),
        ]),
    ]
