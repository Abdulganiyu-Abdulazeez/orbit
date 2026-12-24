import secrets

from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.db import models
from django.utils import timezone
from django.utils.text import slugify


def generate_invite_code() -> str:
    return secrets.token_urlsafe(6).replace("-", "").replace("_", "")[:8].upper()


class User(AbstractUser):
    google_id = models.CharField(max_length=255, blank=True, null=True)

    def __str__(self):
        return self.email or self.username


class Campus(models.Model):
    """Localized community zone (e.g., UNILAG Akoka)."""

    name = models.CharField(max_length=255)
    slug = models.SlugField(max_length=120, unique=True, blank=True, null=True)
    description = models.TextField(blank=True, default="")
    latitude = models.FloatField()
    longitude = models.FloatField()
    radius = models.FloatField(help_text="Radius in meters")
    boundary = models.JSONField(default=list, blank=True)
    is_active = models.BooleanField(default=True)

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(self.name) or "zone"
            candidate = base
            counter = 1
            while Campus.objects.filter(slug=candidate).exclude(pk=self.pk).exists():
                counter += 1
                candidate = f"{base}-{counter}"
            self.slug = candidate
        super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class Location(models.Model):
    TYPE_CHOICES = [
        ("lecture_hall", "Lecture Hall"),
        ("hostel", "Hostel"),
        ("library", "Library"),
        ("facility", "Facility"),
        ("venue", "Event Venue"),
        ("eatery", "Eatery / Buka"),
        ("gate", "Gate / Entrance"),
        ("landmark", "Landmark"),
        ("transport_stop", "Shuttle / Transport Stop"),
        ("hangout", "Hangout Spot"),
        ("shortcut_node", "Shortcut Node"),
        ("other", "Other"),
    ]

    STATUS_CHOICES = [
        ("active", "Active"),
        ("closed", "Temporarily Closed"),
        ("moved", "Moved / Renamed"),
    ]

    campus = models.ForeignKey(Campus, on_delete=models.CASCADE, related_name="locations")
    name = models.CharField(max_length=255)
    official_name = models.CharField(max_length=255, blank=True, default="")
    description = models.TextField(blank=True, default="")
    aliases = models.JSONField(default=list, blank=True)
    latitude = models.FloatField()
    longitude = models.FloatField()
    type = models.CharField(max_length=50, choices=TYPE_CHOICES)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="active")
    is_verified = models.BooleanField(default=False)
    visit_count = models.PositiveIntegerField(default=0)
    confirmation_count = models.PositiveIntegerField(default=0)
    last_confirmed_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_locations",
    )
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.name


class Review(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reviews"
    )
    location = models.ForeignKey(Location, on_delete=models.CASCADE, related_name="reviews")
    rating = models.IntegerField(choices=[(i, i) for i in range(1, 6)])
    comment = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("user", "location")

    def __str__(self):
        return f"{self.user} - {self.location} ({self.rating})"


class LocationConfirmation(models.Model):
    """Community 'still accurate' confirmation vote for a mapped place."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="location_confirmations"
    )
    location = models.ForeignKey(
        Location, on_delete=models.CASCADE, related_name="confirmations"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("user", "location")

    def __str__(self):
        return f"{self.user} confirmed {self.location}"


class LocationEditSuggestion(models.Model):
    """Crowdsourced suggestion to add local aliases or fix an outdated name."""

    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("approved", "Approved"),
        ("rejected", "Rejected"),
    ]

    location = models.ForeignKey(
        Location, on_delete=models.CASCADE, related_name="edit_suggestions"
    )
    suggested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="location_suggestions"
    )
    suggested_name = models.CharField(max_length=255, blank=True, default="")
    suggested_aliases = models.JSONField(default=list, blank=True)
    suggested_description = models.TextField(blank=True, default="")
    note = models.TextField(blank=True, default="")
    upvoter_ids = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")
    created_at = models.DateTimeField(auto_now_add=True)

    def apply_to_location(self):
        loc = self.location
        changed_fields = []
        if self.suggested_name and self.suggested_name.strip():
            old_name = loc.name
            new_name = self.suggested_name.strip()
            if old_name != new_name:
                aliases = list(loc.aliases or [])
                if old_name not in aliases:
                    aliases.append(old_name)
                loc.name = new_name
                loc.aliases = aliases
                changed_fields.extend(["name", "aliases"])
        if self.suggested_aliases:
            aliases = list(loc.aliases or [])
            existing_lower = {a.lower() for a in aliases}
            added = False
            for alias in self.suggested_aliases:
                cleaned = str(alias).strip()
                if cleaned and cleaned.lower() not in existing_lower and cleaned.lower() != loc.name.lower():
                    aliases.append(cleaned)
                    existing_lower.add(cleaned.lower())
                    added = True
            if added:
                loc.aliases = aliases
                if "aliases" not in changed_fields:
                    changed_fields.append("aliases")
        if self.suggested_description and self.suggested_description.strip():
            loc.description = self.suggested_description.strip()
            changed_fields.append("description")
        if changed_fields:
            loc.save(update_fields=list(set(changed_fields)) + ["updated_at"])
        self.status = "approved"
        self.save(update_fields=["status"])

    def __str__(self):
        return f"Suggestion for {self.location.name} ({self.status})"


# --- Phase 3: Passive Auto-Mapping, Private Zones & Community Shortcuts ---


class PrivateZone(models.Model):
    """User-defined zone where auto-mapping pauses and traces are clipped."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="private_zones"
    )
    label = models.CharField(max_length=100)
    latitude = models.FloatField()
    longitude = models.FloatField()
    radius_meters = models.FloatField(default=80.0)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.user} - {self.label}"


class SavedPlace(models.Model):
    """A spot someone kept for themselves under their own name for it. Only they can see it."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="saved_places"
    )
    name = models.CharField(max_length=100)
    detail = models.CharField(max_length=255, blank=True, default="")
    latitude = models.FloatField()
    longitude = models.FloatField()
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.user} - {self.name}"


class DwellDismissal(models.Model):
    """Areas where a user asked Orbit not to prompt for spot naming again."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="dwell_dismissals"
    )
    latitude = models.FloatField()
    longitude = models.FloatField()
    radius_meters = models.FloatField(default=35.0)
    reason = models.CharField(
        max_length=20,
        choices=[("private", "Private"), ("dismissed", "Dismissed")],
        default="dismissed",
    )
    created_at = models.DateTimeField(auto_now_add=True)


class GpsTrace(models.Model):
    """Anonymized, privacy-clipped walking trace used to discover popular shortcuts."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="gps_traces",
    )
    campus = models.ForeignKey(
        Campus, on_delete=models.SET_NULL, null=True, blank=True, related_name="gps_traces"
    )
    coordinates = models.JSONField(default=list)
    distance_meters = models.FloatField(default=0.0)
    duration_seconds = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)


class CommunityShortcut(models.Model):
    """Crowdsourced local pedestrian path / cut-through blended into Orbit routing."""

    campus = models.ForeignKey(Campus, on_delete=models.CASCADE, related_name="shortcuts")
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    coordinates = models.JSONField(default=list)  # [[lng, lat], ...]
    distance_meters = models.FloatField(default=0.0)
    estimated_walk_seconds = models.PositiveIntegerField(default=60)
    walk_count = models.PositiveIntegerField(default=1)
    unique_walker_ids = models.JSONField(default=list, blank=True)
    is_well_lit = models.BooleanField(default=True)
    daytime_only = models.BooleanField(default=False)
    is_verified = models.BooleanField(default=False)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_shortcuts",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.name} ({self.campus.name})"


# --- Phase 5: Connections, Event / Party Venue Rooms & Live Sharing ---


class Friendship(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("accepted", "Accepted"),
        ("declined", "Declined"),
        ("blocked", "Blocked"),
    ]

    requester = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="sent_friend_requests"
    )
    addressee = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="received_friend_requests"
    )
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")
    # Only this person can see or undo the block
    blocked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="blocks_made",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("requester", "addressee")

    def __str__(self):
        return f"{self.requester} -> {self.addressee} ({self.status})"


class FriendCircle(models.Model):
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="friend_circles"
    )
    name = models.CharField(max_length=100)
    members = models.ManyToManyField(
        settings.AUTH_USER_MODEL, blank=True, related_name="member_of_circles"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.name} ({self.owner})"


class EventRoom(models.Model):
    """Shared event/party venue room where friends navigate & see each other live."""

    host = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="hosted_events"
    )
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    location = models.ForeignKey(
        Location, on_delete=models.SET_NULL, null=True, blank=True, related_name="events"
    )
    venue_name = models.CharField(max_length=255)
    latitude = models.FloatField()
    longitude = models.FloatField()
    starts_at = models.DateTimeField(default=timezone.now)
    ends_at = models.DateTimeField()
    invite_code = models.CharField(max_length=16, unique=True, default=generate_invite_code)
    participants = models.ManyToManyField(
        settings.AUTH_USER_MODEL, blank=True, related_name="joined_events"
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.title} @ {self.venue_name}"


class LiveShareSession(models.Model):
    """Time-boxed live location sharing session with friends, a circle, or an event room."""

    SCOPE_CHOICES = [
        ("friends", "All Accepted Connections"),
        ("circle", "Specific Friend Circle"),
        ("event", "Event / Venue Room"),
    ]

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="live_share_sessions"
    )
    scope = models.CharField(max_length=20, choices=SCOPE_CHOICES, default="friends")
    circle = models.ForeignKey(
        FriendCircle, on_delete=models.SET_NULL, null=True, blank=True, related_name="live_sessions"
    )
    event = models.ForeignKey(
        EventRoom, on_delete=models.SET_NULL, null=True, blank=True, related_name="live_sessions"
    )
    expires_at = models.DateTimeField()
    is_active = models.BooleanField(default=True)
    last_latitude = models.FloatField(null=True, blank=True)
    last_longitude = models.FloatField(null=True, blank=True)
    last_accuracy = models.FloatField(null=True, blank=True)
    last_heading = models.FloatField(null=True, blank=True)
    micro_zone = models.CharField(max_length=80, blank=True, default="")
    last_updated_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    @property
    def is_currently_live(self) -> bool:
        return self.is_active and self.expires_at > timezone.now()

    def __str__(self):
        return f"{self.user} live ({self.scope})"
