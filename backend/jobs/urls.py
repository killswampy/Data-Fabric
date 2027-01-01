from django.urls import path

from . import views

urlpatterns = [
    path("jobs/<uuid:pk>/resume/", views.resume),
    path("jobs/<uuid:pk>/cell/", views.cell),
    path("jobs/", views.jobs),
    path("jobs/<uuid:pk>/", views.detail),
    path("jobs/<uuid:pk>/progress/", views.progress),
    path("jobs/<uuid:pk>/cancel/", views.cancel),
    path("jobs/<uuid:pk>/export/", views.export),
    path("drafts/<uuid:pk>/", views.draft),
    path("schemas/select/", views.select_changes),
    path("schemas/", views.schemas),
    path("schemas/limits/", views.limits),
    path("schemas/assist/", views.assist),
    path("schemas/<slug:kind>/", views.convert),
]
