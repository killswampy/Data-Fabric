from django.apps import AppConfig
from django.contrib.admin.apps import AdminConfig


class ProtectedAdminConfig(AdminConfig):
    default_site = "users.admin.ProtectedAdminSite"
    default = False


class UsersConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "users"
