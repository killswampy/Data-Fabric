from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def create_policy(apps, schema_editor):
    apps.get_model("users", "TokenPolicy").objects.using(schema_editor.connection.alias).create(pk=1)


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='TokenPolicy',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('default_limit', models.PositiveBigIntegerField(default=1000000, verbose_name='Лимит токенов на аккаунт')),
            ],
            options={
                'verbose_name': 'Общий лимит токенов',
                'verbose_name_plural': 'Общий лимит токенов',
            },
        ),
        migrations.CreateModel(
            name='TokenBudget',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('limit', models.PositiveBigIntegerField(blank=True, help_text='Пусто — общий лимит. Ноль — отключить генерацию. Расход накопительный.', null=True, verbose_name='Индивидуальный лимит')),
                ('used', models.PositiveBigIntegerField(default=0, editable=False, verbose_name='Израсходовано')),
                ('reserved', models.PositiveBigIntegerField(default=0, editable=False, verbose_name='В текущем запросе')),
                ('user', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name='token_budget', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'verbose_name': 'Лимит DeepSeek',
                'verbose_name_plural': 'Токены DeepSeek',
            },
        ),
        migrations.RunPython(create_policy, migrations.RunPython.noop),
    ]
