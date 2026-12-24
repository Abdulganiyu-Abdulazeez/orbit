from rest_framework import serializers

from .models import (
    Campus,
    CommunityShortcut,
    DwellDismissal,
    EventRoom,
    FriendCircle,
    Friendship,
    GpsTrace,
    LiveShareSession,
    Location,
    LocationEditSuggestion,
    PrivateZone,
    SavedPlace,
    Review,
    User,
)


class UserSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    profile_picture = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "username", "email", "name", "profile_picture", "google_id"]
        extra_kwargs = {"password": {"write_only": True}}

    def get_name(self, obj):
        return f"{obj.first_name} {obj.last_name}".strip() or obj.username

    def get_profile_picture(self, obj):
        profile = getattr(obj, "profile", None)
        return profile.profile_picture if profile else ""


class PublicUserSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    profile_picture = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "username", "name", "profile_picture"]

    def get_name(self, obj):
        return f"{obj.first_name} {obj.last_name}".strip() or obj.username

    def get_profile_picture(self, obj):
        profile = getattr(obj, "profile", None)
        return profile.profile_picture if profile else ""


class CampusSerializer(serializers.ModelSerializer):
    location_count = serializers.SerializerMethodField()
    shortcut_count = serializers.SerializerMethodField()

    class Meta:
        model = Campus
        fields = [
            "id",
            "name",
            "slug",
            "description",
            "latitude",
            "longitude",
            "radius",
            "boundary",
            "is_active",
            "location_count",
            "shortcut_count",
        ]

    def get_location_count(self, obj):
        return obj.locations.count()

    def get_shortcut_count(self, obj):
        return obj.shortcuts.filter(is_verified=True).count()


class LocationSerializer(serializers.ModelSerializer):
    average_rating = serializers.SerializerMethodField()
    review_count = serializers.SerializerMethodField()
    user_confirmed = serializers.SerializerMethodField()
    distance_meters = serializers.SerializerMethodField()

    class Meta:
        model = Location
        fields = [
            "id",
            "campus",
            "name",
            "official_name",
            "description",
            "aliases",
            "latitude",
            "longitude",
            "type",
            "status",
            "is_verified",
            "visit_count",
            "confirmation_count",
            "last_confirmed_at",
            "created_by",
            "average_rating",
            "review_count",
            "user_confirmed",
            "distance_meters",
        ]
        read_only_fields = [
            "is_verified",
            "visit_count",
            "confirmation_count",
            "last_confirmed_at",
            "created_by",
            "average_rating",
            "review_count",
            "user_confirmed",
            "distance_meters",
        ]

    def get_average_rating(self, obj):
        avg = getattr(obj, "average_rating", None)
        if avg is not None:
            return round(float(avg), 2)
        return None

    def get_review_count(self, obj):
        count = getattr(obj, "review_count", None)
        if count is not None:
            return int(count)
        return obj.reviews.count()

    def get_user_confirmed(self, obj):
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            return obj.confirmations.filter(user=request.user).exists()
        return False

    def get_distance_meters(self, obj):
        dist = getattr(obj, "_distance_meters", None)
        return round(float(dist), 1) if dist is not None else None


class ReviewSerializer(serializers.ModelSerializer):
    user_name = serializers.SerializerMethodField()

    class Meta:
        model = Review
        fields = ["id", "user", "user_name", "location", "rating", "comment", "created_at"]
        read_only_fields = ["user", "user_name", "created_at"]

    def validate(self, attrs):
        request = self.context.get("request")
        # A review belongs to one place; moving it would bypass the one-review-per-place rule.
        if self.instance is not None and "location" in attrs and attrs["location"] != self.instance.location:
            raise serializers.ValidationError({"location": "A review cannot be moved to another location."})
        if self.instance is None and request and request.user.is_authenticated:
            location = attrs.get("location")
            if location and Review.objects.filter(user=request.user, location=location).exists():
                raise serializers.ValidationError(
                    {"location": "You have already reviewed this location."}
                )
        return attrs

    def get_user_name(self, obj):
        return obj.user.get_full_name() or obj.user.username


class LocationEditSuggestionSerializer(serializers.ModelSerializer):
    suggested_by_name = serializers.SerializerMethodField()
    upvotes = serializers.SerializerMethodField()
    user_upvoted = serializers.SerializerMethodField()

    class Meta:
        model = LocationEditSuggestion
        fields = [
            "id",
            "location",
            "suggested_by",
            "suggested_by_name",
            "suggested_name",
            "suggested_aliases",
            "suggested_description",
            "note",
            "upvotes",
            "user_upvoted",
            "status",
            "created_at",
        ]
        read_only_fields = [
            "location",
            "suggested_by",
            "suggested_by_name",
            "upvotes",
            "user_upvoted",
            "status",
            "created_at",
        ]

    def get_suggested_by_name(self, obj):
        return obj.suggested_by.get_full_name() or obj.suggested_by.username

    def get_upvotes(self, obj):
        return len(obj.upvoter_ids or [])

    def get_user_upvoted(self, obj):
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            return request.user.id in (obj.upvoter_ids or [])
        return False


class PrivateZoneSerializer(serializers.ModelSerializer):
    class Meta:
        model = PrivateZone
        fields = ["id", "label", "latitude", "longitude", "radius_meters", "created_at"]
        read_only_fields = ["id", "created_at"]


class SavedPlaceSerializer(serializers.ModelSerializer):
    latitude = serializers.FloatField(min_value=-90, max_value=90)
    longitude = serializers.FloatField(min_value=-180, max_value=180)

    class Meta:
        model = SavedPlace
        fields = ["id", "name", "detail", "latitude", "longitude", "created_at"]
        read_only_fields = ["id", "created_at"]


class DwellDismissalSerializer(serializers.ModelSerializer):
    class Meta:
        model = DwellDismissal
        fields = ["id", "latitude", "longitude", "radius_meters", "reason", "created_at"]
        read_only_fields = ["id", "created_at"]


class GpsTraceSerializer(serializers.ModelSerializer):
    class Meta:
        model = GpsTrace
        fields = ["id", "campus", "coordinates", "distance_meters", "duration_seconds", "created_at"]
        read_only_fields = ["id", "distance_meters", "created_at"]


class CommunityShortcutSerializer(serializers.ModelSerializer):
    unique_walker_count = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = CommunityShortcut
        fields = [
            "id",
            "campus",
            "name",
            "description",
            "coordinates",
            "distance_meters",
            "estimated_walk_seconds",
            "walk_count",
            "unique_walker_count",
            "is_well_lit",
            "daytime_only",
            "is_verified",
            "created_by",
            "created_by_name",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "distance_meters",
            "estimated_walk_seconds",
            "walk_count",
            "unique_walker_count",
            "is_verified",
            "created_by",
            "created_by_name",
            "created_at",
        ]

    def get_unique_walker_count(self, obj):
        return max(1, len(obj.unique_walker_ids or []))

    def get_created_by_name(self, obj):
        if not obj.created_by:
            return "Orbit Community"
        return obj.created_by.get_full_name() or obj.created_by.username


class FriendshipSerializer(serializers.ModelSerializer):
    requester_info = PublicUserSerializer(source="requester", read_only=True)
    addressee_info = PublicUserSerializer(source="addressee", read_only=True)

    class Meta:
        model = Friendship
        fields = [
            "id",
            "requester",
            "addressee",
            "requester_info",
            "addressee_info",
            "status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "requester", "status", "created_at", "updated_at"]


class FriendCircleSerializer(serializers.ModelSerializer):
    members_info = PublicUserSerializer(source="members", many=True, read_only=True)

    class Meta:
        model = FriendCircle
        fields = ["id", "name", "members", "members_info", "created_at"]
        read_only_fields = ["id", "created_at"]

    def validate_members(self, members):
        from django.db.models import Q

        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return members
        user = request.user
        friend_ids = set()
        for req_id, addr_id in Friendship.objects.filter(
            Q(requester=user) | Q(addressee=user), status="accepted"
        ).values_list("requester_id", "addressee_id"):
            friend_ids.add(addr_id if req_id == user.id else req_id)
        strangers = [m.username for m in members if m.id not in friend_ids]
        if strangers:
            raise serializers.ValidationError(
                f"Circles can only contain accepted connections (not: {', '.join(strangers)})."
            )
        return members


class EventRoomSerializer(serializers.ModelSerializer):
    host_info = PublicUserSerializer(source="host", read_only=True)
    participants_info = PublicUserSerializer(source="participants", many=True, read_only=True)
    participant_count = serializers.SerializerMethodField()
    is_joined = serializers.SerializerMethodField()

    class Meta:
        model = EventRoom
        fields = [
            "id",
            "host",
            "host_info",
            "title",
            "description",
            "location",
            "venue_name",
            "latitude",
            "longitude",
            "starts_at",
            "ends_at",
            "invite_code",
            "participants_info",
            "participant_count",
            "is_joined",
            "is_active",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "host",
            "host_info",
            "invite_code",
            "participants_info",
            "participant_count",
            "is_joined",
            "created_at",
        ]

    def get_participant_count(self, obj):
        return obj.participants.count()

    def get_is_joined(self, obj):
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            return obj.host_id == request.user.id or obj.participants.filter(id=request.user.id).exists()
        return False


class LiveShareSessionSerializer(serializers.ModelSerializer):
    user_info = PublicUserSerializer(source="user", read_only=True)
    event_title = serializers.SerializerMethodField()
    is_currently_live = serializers.BooleanField(read_only=True)

    class Meta:
        model = LiveShareSession
        fields = [
            "id",
            "user",
            "user_info",
            "scope",
            "circle",
            "event",
            "event_title",
            "expires_at",
            "is_active",
            "is_currently_live",
            "last_latitude",
            "last_longitude",
            "last_accuracy",
            "last_heading",
            "micro_zone",
            "last_updated_at",
            "created_at",
        ]
        # Sessions are created and updated only by the dedicated view logic (create/ping/stop).
        read_only_fields = fields

    def get_event_title(self, obj):
        return obj.event.title if obj.event else None
