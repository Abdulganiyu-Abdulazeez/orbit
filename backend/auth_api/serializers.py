import re
import uuid

from django.contrib.auth import get_user_model
from rest_framework import serializers

from .models import AuthToken, UserProfile

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "username", "email", "first_name", "last_name")
        read_only_fields = ("id",)


class UserProfileSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)

    class Meta:
        model = UserProfile
        fields = (
            "id",
            "user",
            "student_id",
            "university_email",
            "phone_number",
            "profile_picture",
            "department",
            "year_of_study",
            "bio",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")

    def validate_student_id(self, value):
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    def validate_university_email(self, value):
        if value is None:
            return None
        cleaned = value.strip().lower()
        return cleaned or None


class SignUpSerializer(serializers.Serializer):
    """Serializer for user registration."""

    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    username = serializers.CharField(max_length=150, required=False, allow_blank=True)
    university_email = serializers.EmailField()
    password = serializers.CharField(
        min_length=8,
        max_length=128,
        write_only=True,
        help_text="Password must be at least 8 characters",
    )
    student_id = serializers.CharField(max_length=50, required=False, allow_blank=True, allow_null=True)
    phone_number = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")

    def validate_username(self, value):
        cleaned = value.strip()
        if cleaned and User.objects.filter(username=cleaned).exists():
            raise serializers.ValidationError("Username already exists")
        return cleaned

    def validate_university_email(self, value):
        normalized = value.strip().lower()
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError("Email already registered")
        if UserProfile.objects.filter(university_email__iexact=normalized).exists():
            raise serializers.ValidationError("University email already in use")
        return normalized

    def validate_student_id(self, value):
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if UserProfile.objects.filter(student_id=cleaned).exists():
            raise serializers.ValidationError("Student ID already registered")
        return cleaned

    def _generate_unique_username(self, email):
        base = re.sub(r"[^a-zA-Z0-9._-]", "", email.split("@")[0])[:120] or "student"
        candidate = base
        while User.objects.filter(username=candidate).exists():
            candidate = f"{base}_{uuid.uuid4().hex[:6]}"
        return candidate

    def create(self, validated_data):
        email = validated_data["university_email"]
        username = validated_data.get("username") or self._generate_unique_username(email)

        user = User.objects.create_user(
            username=username,
            email=email,
            first_name=validated_data["first_name"].strip(),
            last_name=validated_data.get("last_name", "").strip(),
            password=validated_data["password"],
        )

        profile, _ = UserProfile.objects.get_or_create(user=user)
        profile.university_email = email
        profile.student_id = validated_data.get("student_id")
        profile.phone_number = validated_data.get("phone_number", "").strip()
        profile.save()

        return user


class SignInSerializer(serializers.Serializer):
    """Serializer for user login via email or username."""

    email = serializers.EmailField(required=False, allow_blank=True)
    username = serializers.CharField(required=False, allow_blank=True)
    password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        email = (attrs.get("email") or "").strip().lower()
        username = (attrs.get("username") or "").strip()
        if not email and not username:
            raise serializers.ValidationError("Email or username is required.")
        attrs["email"] = email
        attrs["username"] = username
        return attrs


class PasswordResetSerializer(serializers.Serializer):
    """Serializer for password reset request."""

    email = serializers.EmailField()


class TokenSerializer(serializers.ModelSerializer):
    user = UserProfileSerializer(read_only=True)

    class Meta:
        model = AuthToken
        fields = ("token", "user", "created_at", "expires_at")
