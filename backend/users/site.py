from django.contrib.admin import AdminSite
from django.contrib.admin.forms import AdminAuthenticationForm

from .protection import LoginProtection


class StaffLoginForm(LoginProtection, AdminAuthenticationForm):
    admin_login = True

    def __init__(self, request, *args, **kwargs):
        super().__init__(request, *args, **kwargs)
        request._staff_login_form = self


class ProtectedAdminSite(AdminSite):
    login_form = StaffLoginForm
    login_template = "users/staff_login.html"

    def login(self, request, extra_context=None):
        response = super().login(request, extra_context)
        form = getattr(request, "_staff_login_form", None)
        if form:
            if form.status in (429, 503):
                response.status_code = form.status
            form.finish(response)
        return response
