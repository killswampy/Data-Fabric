from django.conf import settings
from django.db import models
from django.core.validators import MinValueValidator, MaxValueValidator


class TokenPolicy(models.Model):
    registration_open = models.BooleanField("Разрешить регистрацию новых пользователей", default=True)
    default_limit = models.PositiveBigIntegerField("Лимит токенов на аккаунт", default=1_000_000)

    max_tables = models.PositiveIntegerField("Таблиц за запуск", default=40, validators=[MinValueValidator(1)])
    max_rows = models.PositiveIntegerField("Строк суммарно", default=5000, validators=[MinValueValidator(1)])
    max_cells = models.PositiveIntegerField("Ячеек суммарно", default=50000, validators=[MinValueValidator(1)],
        help_text="Сумма произведений числа строк и столбцов каждой таблицы.")
    max_table_rows = models.PositiveIntegerField("Строк в одной таблице", null=True, blank=True,
        validators=[MinValueValidator(1)], help_text="Пусто — действует общий предел строк.")
    max_columns = models.PositiveIntegerField("Столбцов в одной таблице", default=2000,
        validators=[MinValueValidator(1), MaxValueValidator(2000)], help_text="Предел SQLite — 2 000.")
    max_prompt = models.PositiveIntegerField("Символов в запросе помощнику", default=4000,
        validators=[MinValueValidator(1), MaxValueValidator(16000)])

    class Meta:
        verbose_name = "Лимиты генерации"
        verbose_name_plural = "Лимиты генерации"

    def __str__(self):
        return f"До {self.max_rows:,} строк · {self.max_cells:,} ячеек"


class TokenBudget(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="token_budget")
    limit = models.PositiveBigIntegerField("Индивидуальный лимит", null=True, blank=True,
        help_text="Пусто — общий лимит. Ноль — отключить генерацию. Расход накопительный.")
    used = models.PositiveBigIntegerField("Израсходовано", default=0, editable=False)
    reserved = models.PositiveBigIntegerField("В текущем запросе", default=0, editable=False)

    class Meta:
        verbose_name = "Лимит DeepSeek"
        verbose_name_plural = "Токены DeepSeek"

    def __str__(self):
        return str(self.user)

    def save(self, *args, **kwargs):
        # Usage is updated atomically by the provider, never by stale admin forms.
        if not self._state.adding and "update_fields" not in kwargs:
            kwargs["update_fields"] = ["limit"]
        super().save(*args, **kwargs)

    def effective_limit(self):
        if self.limit is not None:
            return self.limit
        return TokenPolicy.objects.get_or_create(pk=1)[0].default_limit


class Visit(models.Model):
    day = models.DateField("Дата", db_index=True)
    visitor = models.CharField(max_length=64, editable=False)
    ip = models.GenericIPAddressField("IP-адрес")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
                             null=True, verbose_name="Аккаунт")
    first_seen = models.DateTimeField("Первый визит")
    last_seen = models.DateTimeField("Последняя активность", db_index=True)

    class Meta:
        verbose_name = "Посещение"
        verbose_name_plural = "Посещения сайта"
        ordering = ["-last_seen", "-pk"]
        constraints = [
            models.UniqueConstraint(fields=["day", "visitor", "ip", "user"],
                                    name="visit_account_day"),
            models.UniqueConstraint(fields=["day", "visitor", "ip"],
                                    condition=models.Q(user=None), name="visit_guest_day"),
        ]

    def __str__(self):
        return f"{self.day} · {self.ip}"
