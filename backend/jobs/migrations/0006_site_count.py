from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("jobs", "0005_checkpoint")]
    operations = [
        migrations.AddField("dataset", "site_count", models.PositiveIntegerField(default=0)),
    ]
