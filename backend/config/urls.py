from django.contrib import admin
from pathlib import Path
from django.views.static import serve as static_files
from django.urls import include, path, re_path
from .site import site

urlpatterns = [
    path("", site),
    path("editor/", site),
    re_path(r"^(?P<filename>assets/[^/]+|(?:datafabrick-(?:logo(?:-ru|-en)?|mark)|generator-background)\.png)$", site),
    path("api/", include("jobs.urls")),
    path('admin/', admin.site.urls),
    re_path(r"^static/(?P<path>admin/[\w./-]+)$", static_files, {"document_root": Path(admin.__file__).parent / "static"}),
    path("api/auth/", include("users.urls")),
    path("api/generations/", include("generation.urls")),
]
