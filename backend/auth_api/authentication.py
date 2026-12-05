from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed
from django.utils import timezone

from .models import AuthToken


class CustomTokenAuthentication(BaseAuthentication):
    """Bearer token authentication backed by auth_api.AuthToken."""

    def authenticate(self, request):
        auth_header = request.META.get("HTTP_AUTHORIZATION")
        if not auth_header:
            return None

        parts = auth_header.split()
        if len(parts) != 2 or parts[0] != "Bearer":
            return None

        token = parts[1]
        try:
            auth_token = AuthToken.objects.select_related("user").get(
                token=token,
                is_active=True,
            )
            if auth_token.expires_at < timezone.now():
                auth_token.is_active = False
                auth_token.save(update_fields=["is_active"])
                raise AuthenticationFailed("Token expired")

            if not auth_token.user.is_active:
                raise AuthenticationFailed("User account is inactive")

            return (auth_token.user, auth_token)
        except AuthToken.DoesNotExist:
            raise AuthenticationFailed("Invalid token")

    def authenticate_header(self, request):
        return "Bearer"
