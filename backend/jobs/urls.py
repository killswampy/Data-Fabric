from django.urls import path

from . import views

urlpatterns = [
    path("jobs/", views.jobs),
    path("jobs/<uuid:pk>/", views.detail),
    path("jobs/<uuid:pk>/progress/", views.progress),
    path("jobs/<uuid:pk>/cancel/", views.cancel),
    path("jobs/<uuid:pk>/export/", views.export),
    path("schemas/", views.schemas),
    path("schemas/<slug:kind>/", views.convert),
]
