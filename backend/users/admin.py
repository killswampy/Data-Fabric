from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.contrib.auth.models import User
from .models import TokenBudget, TokenPolicy


@admin.register(TokenPolicy)
class PolicyAdmin(admin.ModelAdmin):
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
