from datetime import timedelta

from django.db.models import Count, Q, Sum
from django.contrib.admin.models import LogEntry
from jobs.models import Dataset, DailyUsage
from django.utils import timezone
from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.contrib.auth.models import User
from .models import TokenBudget, TokenPolicy, Visit


@admin.register(TokenPolicy)
class PolicyAdmin(admin.ModelAdmin):
    fieldsets = (
        ("Доступ", {"fields": ("registration_open",), "description": "Отключение регистрации закроет создание аккаунтов для всех новых посетителей. Вход останется доступен."}),
        ("Набор данных", {"fields": ("max_tables", "max_rows", "max_cells")}),
        ("Одна таблица", {"fields": ("max_table_rows", "max_columns")}),
        ("Нейросеть", {"fields": ("max_prompt", "default_limit")}),
    )

    def get_fieldsets(self, request, obj=None):
        # Keep the existing token-only form usable across upgrades.
        if request.method == "POST" and not any(k.startswith("max_") for k in request.POST):
            return ((None, {"fields": ("default_limit",)}),)
        return self.fieldsets

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class BudgetInline(admin.StackedInline):
    model = TokenBudget
    can_delete = False
    extra = 1
    max_num = 1
    readonly_fields = ("used", "reserved", "remaining")

    @admin.display(description="Доступно токенов")
    def remaining(self, obj):
        return max(0, obj.effective_limit() - obj.used - obj.reserved)


admin.site.unregister(User)


@admin.register(User)
class AccountAdmin(UserAdmin):
    inlines = [BudgetInline]
    list_display = (*UserAdmin.list_display, "spent", "budget")
    actions = ["reset_usage"]

    def get_queryset(self, request):
        return super().get_queryset(request).select_related("token_budget")

    @admin.display(description="Расход")
    def spent(self, obj):
        return getattr(getattr(obj, "token_budget", None), "used", 0)

    @admin.display(description="Лимит")
    def budget(self, obj):
        value = getattr(getattr(obj, "token_budget", None), "limit", None)
        return value if value is not None else "Общий"

    @admin.action(description="Обнулить расход токенов выбранных пользователей", permissions=["change"])
    def reset_usage(self, request, queryset):
        for user in queryset:
            TokenBudget.objects.filter(user=user).update(used=0)
            self.log_change(request, user, "Сброшен расход токенов")
        self.message_user(request, "Расход токенов сброшен.")


class StatusFilter(admin.SimpleListFilter):
    title = "Статус"
    parameter_name = "status"

    def lookups(self, request, model_admin):
        return [("guest", "Гость"), ("account", "В аккаунте")]

    def queryset(self, request, queryset):
        if self.value() in ("guest", "account"):
            return queryset.filter(user__isnull=self.value() == "guest")
        return queryset


@admin.register(Visit)
class VisitAdmin(admin.ModelAdmin):
    change_list_template = "users/visits.html"
    list_display = ("ip", "status", "user", "first_seen", "last_seen")
    list_select_related = ("user",)
    list_filter = (StatusFilter, "day")
    search_fields = ("ip", "user__username", "user__email", "user__first_name")
    list_per_page = 50
    list_display_links = None
    actions = None

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        # Django checks every registered child model during a cascade.
        # Keep the visit log read-only outside the account deletion flow.
        route = getattr(request.resolver_match, "url_name", None)
        return (obj is not None and obj.user_id is not None
                and route in {"auth_user_delete", "auth_user_changelist"}
                and request.user.has_perm("auth.delete_user"))

    @admin.display(description="Статус")
    def status(self, obj):
        return "В аккаунте" if obj.user_id else "Гость"

    def changelist_view(self, request, extra_context=None):
        if not self.has_view_permission(request):
            return super().changelist_view(request, extra_context)
        now = timezone.now()
        day = timezone.localdate(now)
        stats = Visit.objects.filter(day=day).aggregate(
            total=Count("visitor", distinct=True),
            signed=Count("visitor", distinct=True, filter=Q(user__isnull=False)),
            accounts=Count("user", distinct=True),
        )
        stats["guests"] = stats["total"] - stats["signed"]
        stats["active"] = Visit.objects.filter(
            last_seen__gte=now - timedelta(minutes=5)
        ).values("visitor").distinct().order_by().count()
        periods = []
        first = day - timedelta(days=29)
        jobs = Dataset.objects.exclude(state__in=["saved", "draft"])
        for days in (1, 7, 30):
            start = day - timedelta(days=days - 1)
            totals = jobs.filter(created__date__gte=start).aggregate(
                runs=Count("id"), failures=Count("id", filter=Q(state="failed")))
            periods.append(dict(days=days, **totals,
                people=Visit.objects.filter(day__gte=start).order_by().values("visitor").distinct().count(),
                tokens=DailyUsage.objects.filter(day__gte=start).aggregate(n=Sum("tokens"))["n"] or 0))
        visits = dict(Visit.objects.filter(day__gte=first).order_by().values("day")
                      .annotate(n=Count("visitor", distinct=True)).values_list("day", "n"))
        usage = dict(DailyUsage.objects.filter(day__gte=first).values_list("day", "tokens"))
        charts = []
        for name, points in (("Посетители", visits), ("Расход токенов", usage)):
            peak = max(points.values(), default=0) or 1
            dates = [first + timedelta(days=i) for i in range(30)]
            charts.append((name, [(d, points.get(d, 0), round(100 * points.get(d, 0) / peak)) for d in dates]))
        return super().changelist_view(request, {
            **(extra_context or {}), "stats": stats, "day": day, "periods": periods, "charts": charts,
            "title": "Посещения сайта",
        })


@admin.register(LogEntry)
class AuditAdmin(admin.ModelAdmin):
    list_display = ("action_time", "user", "content_type", "object_repr", "get_change_message")
    list_filter = ("action_flag", "content_type")
    actions = None
    list_display_links = None

    def has_view_permission(self, request, obj=None):
        return request.user.is_superuser

    def has_add_permission(self, request):
        return False

    has_change_permission = has_delete_permission = has_add_permission
