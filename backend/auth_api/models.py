from datetime import timedelta
import uuid

from django.conf import settings
from django.db import models
from django.db.models.signals import post_save
from django.dispatch import receiver
from django.utils import timezone


class UserProfile(models.Model):
    """Extended user profile for CampusNav."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="profile",
    )
    student_id = models.CharField(max_length=50, unique=True, null=True, blank=True)
    university_email = models.EmailField(unique=True, null=True, blank=True)
    phone_number = models.CharField(max_length=20, blank=True)
    profile_picture = models.URLField(blank=True)
    department = models.CharField(max_length=100, blank=True)
    year_of_study = models.CharField(
        max_length=50,
        blank=True,
        choices=[
            ("freshman", "Freshman"),
            ("sophomore", "Sophomore"),
            ("junior", "Junior"),
            ("senior", "Senior"),
            ("graduate", "Graduate"),
        ],
    )
    bio = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        label = self.user.get_full_name() or self.user.username
        return f"{label} ({self.student_id or 'no-id'})"

    class Meta:
        verbose_name_plural = "User Profiles"


@receiver(post_save, sender=settings.AUTH_USER_MODEL)
def create_user_profile(sender, instance, created, **kwargs):
    """Ensure every user has a linked UserProfile without violating unique fields."""
    if created:
        UserProfile.objects.get_or_create(
            user=instance,
            defaults={"university_email": instance.email or None},
        )


@receiver(post_save, sender=settings.AUTH_USER_MODEL)
def save_user_profile(sender, instance, **kwargs):
    """Save profile when user is saved if it exists."""
    if hasattr(instance, "profile"):
        instance.profile.save()


class AuthToken(models.Model):
    """Store Bearer authentication tokens for session management."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="auth_token",
    )
    token = models.CharField(max_length=255, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    is_active = models.BooleanField(default=True)

    @classmethod
    def issue_for_user(cls, user, lifetime_days=7):
        """Create or rotate an active Bearer token for the given user."""
        new_token = str(uuid.uuid4())
        expires_at = timezone.now() + timedelta(days=lifetime_days)
        auth_token, created = cls.objects.get_or_create(
            user=user,
            defaults={"token": new_token, "expires_at": expires_at, "is_active": True},
        )
        if not created:
            auth_token.token = new_token
            auth_token.expires_at = expires_at
            auth_token.is_active = True
            auth_token.save()
        return auth_token

    def __str__(self):
        return f"Token for {self.user.username}"

    class Meta:
        verbose_name_plural = "Auth Tokens"
