from django.conf import settings
from django.contrib.auth import authenticate, get_user_model, logout
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from .models import AuthToken, UserProfile
from .serializers import (
    PasswordResetSerializer,
    SignInSerializer,
    SignUpSerializer,
    UserProfileSerializer,
)

User = get_user_model()


GOOGLE_ONLY_ERROR = {
    "error": "Email/password authentication is disabled. Please continue with your Google account."
}


@api_view(["POST"])
@permission_classes([AllowAny])
def sign_up(request):
    """Register a new user and issue a Bearer AuthToken (disabled in Google-only mode)."""
    if not getattr(settings, "ALLOW_PASSWORD_AUTH", False):
        return Response(GOOGLE_ONLY_ERROR, status=status.HTTP_403_FORBIDDEN)

    serializer = SignUpSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    user = serializer.save()
    auth_token = AuthToken.issue_for_user(user)
    profile, _ = UserProfile.objects.get_or_create(user=user)
    profile_serializer = UserProfileSerializer(profile)

    return Response(
        {
            "message": "Account created successfully",
            "token": auth_token.token,
            "user": profile_serializer.data,
            "expires_at": auth_token.expires_at.isoformat(),
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(["POST"])
@permission_classes([AllowAny])
def sign_in(request):
    """Authenticate an existing user by email or username (disabled in Google-only mode)."""
    if not getattr(settings, "ALLOW_PASSWORD_AUTH", False):
        return Response(GOOGLE_ONLY_ERROR, status=status.HTTP_403_FORBIDDEN)

    serializer = SignInSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    email = serializer.validated_data.get("email")
    username = serializer.validated_data.get("username")
    password = serializer.validated_data["password"]

    resolved_username = username
    if email:
        matched_user = User.objects.filter(email__iexact=email).first()
        resolved_username = matched_user.username if matched_user else ""
    elif "@" in username:
        matched_user = User.objects.filter(email__iexact=username).first()
        if matched_user:
            resolved_username = matched_user.username

    user = authenticate(username=resolved_username, password=password)
    if user is None or not user.is_active:
        return Response(
            {"error": "Invalid email/username or password"},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    auth_token = AuthToken.issue_for_user(user)
    profile, _ = UserProfile.objects.get_or_create(user=user)
    profile_serializer = UserProfileSerializer(profile)

    return Response(
        {
            "message": "Login successful",
            "token": auth_token.token,
            "user": profile_serializer.data,
            "expires_at": auth_token.expires_at.isoformat(),
        },
        status=status.HTTP_200_OK,
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def sign_out(request):
    """Deactivate the authenticated user's Bearer token."""
    AuthToken.objects.filter(user=request.user).update(is_active=False)
    logout(request)
    return Response({"message": "Logged out successfully"}, status=status.HTTP_200_OK)


@api_view(["POST"])
@permission_classes([AllowAny])
def verify_token(request):
    """Verify if a Bearer token is valid and return user profile information."""
    token = request.data.get("token")
    if not token:
        return Response({"error": "Token required"}, status=status.HTTP_400_BAD_REQUEST)

    try:
        auth_token = AuthToken.objects.select_related("user").get(token=token, is_active=True)
        if auth_token.expires_at < timezone.now():
            auth_token.is_active = False
            auth_token.save(update_fields=["is_active"])
            return Response({"error": "Token expired"}, status=status.HTTP_401_UNAUTHORIZED)

        profile, _ = UserProfile.objects.get_or_create(user=auth_token.user)
        profile_serializer = UserProfileSerializer(profile)
        return Response(
            {
                "valid": True,
                "user": profile_serializer.data,
                "expires_at": auth_token.expires_at.isoformat(),
            },
            status=status.HTTP_200_OK,
        )
    except AuthToken.DoesNotExist:
        return Response({"error": "Invalid token"}, status=status.HTTP_401_UNAUTHORIZED)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_current_user(request):
    """Return the authenticated user's profile."""
    profile, _ = UserProfile.objects.get_or_create(user=request.user)
    profile_serializer = UserProfileSerializer(profile)
    return Response(profile_serializer.data, status=status.HTTP_200_OK)


@api_view(["PUT"])
@permission_classes([IsAuthenticated])
def update_user_profile(request):
    """Partially update the authenticated user's profile."""
    profile, _ = UserProfile.objects.get_or_create(user=request.user)
    serializer = UserProfileSerializer(profile, data=request.data, partial=True)
    if serializer.is_valid():
        serializer.save()
        return Response(
            {"message": "Profile updated successfully", "user": serializer.data},
            status=status.HTTP_200_OK,
        )
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(["POST"])
@permission_classes([AllowAny])
def request_password_reset(request):
    """Disabled in Google-only authentication mode (no email verification/SMTP required)."""
    if not getattr(settings, "ALLOW_PASSWORD_AUTH", False):
        return Response(GOOGLE_ONLY_ERROR, status=status.HTTP_403_FORBIDDEN)

    serializer = PasswordResetSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    return Response(
        {"error": "Password reset email delivery is not implemented yet."},
        status=status.HTTP_501_NOT_IMPLEMENTED,
    )


@api_view(["GET"])
@permission_classes([AllowAny])
def health_check(request):
    """Health check endpoint."""
    return Response(
        {"status": "ok", "message": "Orbit API is running"},
        status=status.HTTP_200_OK,
    )
