from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('users', '0001_initial'),
    ]

    operations = [
        migrations.CreateModel(
            name='Visit',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('day', models.DateField(db_index=True, verbose_name='Дата')),
                ('visitor', models.CharField(editable=False, max_length=64)),
                ('ip', models.GenericIPAddressField(verbose_name='IP-адрес')),
                ('first_seen', models.DateTimeField(verbose_name='Первый визит')),
                ('last_seen', models.DateTimeField(db_index=True, verbose_name='Последняя активность')),
                ('user', models.ForeignKey(null=True, on_delete=django.db.models.deletion.CASCADE, to=settings.AUTH_USER_MODEL, verbose_name='Аккаунт')),
            ],
            options={
                'verbose_name': 'Посещение',
                'verbose_name_plural': 'Посещения сайта',
                'ordering': ['-last_seen', '-pk'],
            },
        ),
        migrations.AddConstraint(
            model_name='visit',
            constraint=models.UniqueConstraint(fields=('day', 'visitor', 'ip', 'user'), name='visit_account_day'),
        ),
        migrations.AddConstraint(
            model_name='visit',
            constraint=models.UniqueConstraint(condition=models.Q(('user', None)), fields=('day', 'visitor', 'ip'), name='visit_guest_day'),
        ),
    ]
