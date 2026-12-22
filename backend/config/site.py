import re

from django.conf import settings
from django.http import FileResponse, Http404, JsonResponse
from django.views.decorators.http import require_safe

DIST = settings.BASE_DIR.parent / "frontend" / "dist"


@require_safe
def site(request, filename="index.html"):
    if not re.fullmatch(r"index\.html|(?:datafabrick-(?:logo(?:-ru|-en)?|mark)|generator-background)\.png|assets/[\w.-]+\.(js|css)", filename):
        raise Http404
    path = (DIST / filename).resolve()
    if not path.is_relative_to(DIST.resolve()) or not path.is_file():
        raise Http404
    response = FileResponse(path.open("rb"))
    response["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
    )
    response["Cache-Control"] = "no-cache"
    return response


def csrf_failure(request, reason=""):
    return JsonResponse({"error": "Обновите страницу для подтверждения сессии."}, status=403)
