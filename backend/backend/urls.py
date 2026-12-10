"""Root URL configuration for the Orbit backend."""
from django.contrib import admin
from django.urls import path, include

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("auth_api.urls")),
    path("api/", include("api.urls")),
    path("accounts/", include("allauth.urls")),
]
