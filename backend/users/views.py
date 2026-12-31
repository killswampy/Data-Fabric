"""Session authentication using Django's built-in user and forms."""
from functools import wraps
import json

from django import forms
from django.conf import settings

from .verification import verify_registration
from .models import TokenBudget, TokenPolicy
from core.api import Unavailable, unavailable
from django.contrib.auth import get_user_model, login, logout, update_session_auth_hash
from django.contrib.auth.forms import PasswordChangeForm, UserCreationForm
from django.db import IntegrityError, transaction
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST

from .protection import LoginForm, ip_limited


class EmailRegistration(UserCreationForm):
    name = forms.CharField(max_length=150)
    email = forms.EmailField(max_length=150)

    def save(self, commit=True):
        user = super().save(commit=False)
        user.email = self.cleaned_data["email"].lower()
        user.first_name = self.cleaned_data["name"]
        if commit:
            user.save()
        return user


def _session(request, status=200):
    user = request.user
    public = None
    if user.is_authenticated:
        public = {"id": user.pk, "username": user.get_username()}
        if user.email:
            public.update(email=user.email, name=user.first_name)
    return JsonResponse({
        "user": public,
        "passwordRecovery": bool(settings.EMAIL_VERIFICATION),
        "registrationOpen": TokenPolicy.objects.get_or_create(pk=1)[0].registration_open,
        "csrfToken": get_token(request),
    }, status=status)


def _data(request):
    if request.content_type != "application/json":
        return request.POST
    try:
        data = json.loads(request.body)
    except (ValueError, RecursionError):
        return None
    if isinstance(data, dict) and all(isinstance(value, str) for value in data.values()):
        return data
    return None


def _form_post(view):
    @never_cache
    @require_POST
    @wraps(view)
    def wrapped(request):
        try:
            blocked = ip_limited(request)
        except Unavailable:
            return unavailable()
        if blocked:
            return JsonResponse({"error": "Слишком много попыток. Повторите через минуту."}, status=429, headers={"Retry-After": "60"})
        data = _data(request)
        if data and any(len(v) > 1024 or "\x00" in v for v in data.values()):
            return JsonResponse({"error": "Недопустимое значение поля"}, status=400)
        if data is None:
            return JsonResponse({"error": "Ожидается JSON-объект со строковыми полями"}, status=400)
        return view(request, data)

    return wrapped


def _errors(form):
    return JsonResponse({"errors": form.errors.get_json_data()}, status=400)


@never_cache
@require_GET
def me(request):
    return _session(request)


@_form_post
def register(request, data):
    if not TokenPolicy.objects.get_or_create(pk=1)[0].registration_open:
        return JsonResponse({"error": "Регистрация временно закрыта"}, status=409)
    if settings.EMAIL_VERIFICATION and "email" not in data:
        return JsonResponse({"error": "Укажите почту"}, status=400)
    if request.user.is_authenticated:
        return JsonResponse({"error": "Вы уже вошли в систему"}, status=409)
    if "email" in data:
        form = EmailRegistration({
            "username": data["email"].strip().lower(), "email": data["email"],
            "name": data.get("name", ""), "password1": data.get("password", ""),
            "password2": data.get("password", ""),
        })
    else:
        form = UserCreationForm(data)
    if not form.is_valid():
        return _errors(form)
    if settings.EMAIL_VERIFICATION:
        email = form.cleaned_data["email"].lower()
        if email != form.cleaned_data["username"]:
            return JsonResponse({"error": "Укажите адрес почты без нестандартных символов."}, status=400)
        response = verify_registration(request, email, data.get("code"))
        if response is not None:
            return response
    try:
        with transaction.atomic():
            user = form.save()
    except IntegrityError:
        # Another request may have taken the name after form validation.
        if not get_user_model().objects.filter(username=form.cleaned_data["username"]).exists():
            raise
        return JsonResponse({"error": "Имя пользователя уже занято"}, status=409)
    login(request, user)
    return _session(request, status=201)


@_form_post
def sign_in(request, data):
    if "email" in data:
        data = {**data, "username": data["email"].strip().lower()}
    form = LoginForm(request, data=data)
    if not form.is_valid():
        body = {"errors": form.errors.get_json_data()}
        if form.captcha:
            body["captcha"] = form.captcha
        return form.finish(JsonResponse(body, status=form.status))
    login(request, form.get_user())
    return form.finish(_session(request))


@never_cache
@require_POST
def sign_out(request):
    logout(request)
    return _session(request)


@_form_post
def change_password(request, data):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Требуется вход в систему"}, status=401)
    form = PasswordChangeForm(request.user, data=data)
    if not form.is_valid():
        return _errors(form)
    user = form.save()
    update_session_auth_hash(request, user)
    return _session(request)


@never_cache
@require_GET
def budget(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Требуется вход в систему"}, status=401)
    account = TokenBudget.objects.filter(user=request.user).first() or TokenBudget(user=request.user)
    return JsonResponse({"used": account.used, "limit": account.effective_limit()})


@_form_post
def reset_password(request, data):
    from django.contrib.auth.forms import SetPasswordForm
    from django.contrib.auth.tokens import default_token_generator
    from django.core.mail import send_mail
    from core.limits import limited
    from .protection import fingerprint

    if not settings.EMAIL_VERIFICATION:
        return JsonResponse({"error": "Отправка почты отключена."}, status=503)
    address = data.get("email", "").strip().lower()
    if not address or len(address) > 150:
        return JsonResponse({"error": "Укажите почту"}, status=400)
    try:
        forms.EmailField().clean(address)
    except forms.ValidationError:
        return JsonResponse({"error": "Укажите почту"}, status=400)
    identity = fingerprint("reset:" + address)
    try:
        if "token" not in data and limited("reset-ip:" + fingerprint(request.META.get("REMOTE_ADDR", "")), 10, 3600):
            return JsonResponse({"error": "Лимит отправки писем. Попробуйте позже."}, status=429)
        if limited(("check-reset:" if "token" in data else "send-reset:") + identity, 10 if "token" in data else 3, 3600):
            return JsonResponse({"error": "Лимит отправки писем. Попробуйте позже."}, status=429)
    except Unavailable:
        return unavailable()
    accounts = get_user_model().objects.filter(username=address, email__iexact=address,
                                              is_active=True, is_staff=False, is_superuser=False)
    if "token" not in data:
        user = accounts.first()
        if user and user.has_usable_password():
            token = default_token_generator.make_token(user)
            try:
                send_mail("Data Fabric · Сброс пароля", f"Код сброса пароля / Password reset token: {token}",
                          None, [user.email], fail_silently=True)
            except (OSError, ValueError):
                pass
        return JsonResponse({"requested": True})
    with transaction.atomic():
        user = accounts.select_for_update().first()
        if not user or not user.has_usable_password() or not default_token_generator.check_token(user, data["token"].strip()):
            return JsonResponse({"error": "Неверный или просроченный код."}, status=400)
        form = SetPasswordForm(user, {"new_password1": data.get("password"), "new_password2": data.get("password")})
        if not form.is_valid():
            return _errors(form)
        form.save()
    return JsonResponse({"changed": True})
