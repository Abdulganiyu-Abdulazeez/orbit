import json
import logging
import re
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import timedelta

from asgiref.sync import async_to_sync
from django.conf import settings
from channels.layers import get_channel_layer
from django.db.models import Avg, Count, F, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated, IsAuthenticatedOrReadOnly
from rest_framework.response import Response
from rest_framework.views import APIView

from auth_api.models import AuthToken, UserProfile
from auth_api.serializers import UserProfileSerializer

from .geo import clip_trace_for_privacy, haversine_meters, polyline_length_meters, polylines_overlap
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
    LocationConfirmation,
    LocationEditSuggestion,
    PrivateZone,
    SavedPlace,
    Review,
    User,
)
from .routing import WALKING_SPEED_MPS, compute_orbit_route
from .serializers import (
    CampusSerializer,
    CommunityShortcutSerializer,
    DwellDismissalSerializer,
    EventRoomSerializer,
    FriendCircleSerializer,
    FriendshipSerializer,
    GpsTraceSerializer,
    LiveShareSessionSerializer,
    LocationEditSuggestionSerializer,
    LocationSerializer,
    PrivateZoneSerializer,
    SavedPlaceSerializer,
    PublicUserSerializer,
    ReviewSerializer,
)

GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo"
GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"
AUTO_VERIFY_THRESHOLD = 3

logger = logging.getLogger(__name__)


def _safe_int(value, default: int) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _safe_float(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _broadcast_live_event(group_name: str, payload: dict):
    """Best-effort broadcast to a Django Channels WebSocket group."""
    try:
        channel_layer = get_channel_layer()
        if channel_layer is not None:
            async_to_sync(channel_layer.group_send)(
                group_name,
                {"type": "live.message", "payload": payload},
            )
    except Exception:
        logger.exception("Live broadcast to %s failed", group_name)


def _accepted_friend_ids(user: User) -> set[int]:
    qs = Friendship.objects.filter(
        Q(requester=user) | Q(addressee=user),
        status="accepted",
    ).values_list("requester_id", "addressee_id")
    ids: set[int] = set()
    for req_id, addr_id in qs:
        ids.add(addr_id if req_id == user.id else req_id)
    return ids


class IsOwnerOrStaffOrReadOnly(permissions.BasePermission):
    """Allow read access to anyone; writes only to the object owner or staff."""

    owner_field = "user"

    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            return True
        if request.user and request.user.is_staff:
            return True
        return getattr(obj, self.owner_field, None) == request.user


class IsLocationCreatorOrStaffOrReadOnly(IsOwnerOrStaffOrReadOnly):
    owner_field = "created_by"


class CampusViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Campus.objects.filter(is_active=True).order_by("id")
    serializer_class = CampusSerializer


class LocationViewSet(viewsets.ModelViewSet):
    serializer_class = LocationSerializer
    permission_classes = [IsAuthenticatedOrReadOnly, IsLocationCreatorOrStaffOrReadOnly]

    def get_queryset(self):
        queryset = Location.objects.annotate(
            average_rating=Avg("reviews__rating"),
            review_count=Count("reviews"),
        ).order_by("-is_verified", "-visit_count", "name")

        search = self.request.query_params.get("search")
        location_type = self.request.query_params.get("type")
        campus_id = self.request.query_params.get("campus")

        if campus_id:
            queryset = queryset.filter(campus_id=campus_id)
        if search:
            queryset = queryset.filter(
                Q(name__icontains=search)
                | Q(official_name__icontains=search)
                | Q(aliases__icontains=search)
                | Q(description__icontains=search)
            )
        if location_type:
            queryset = queryset.filter(type=location_type)
        return queryset

    def perform_create(self, serializer):
        serializer.save(
            created_by=self.request.user if self.request.user.is_authenticated else None,
            is_verified=False,
        )

    @action(detail=False, methods=["get"], permission_classes=[AllowAny])
    def nearby(self, request):
        """Find mapped places within `radius` meters of (lat, lng) for duplicate checks & dwell detection."""
        try:
            lat = float(request.query_params.get("lat", ""))
            lng = float(request.query_params.get("lng", ""))
        except ValueError:
            return Response(
                {"error": "Valid numeric lat and lng query parameters are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            radius = min(2000.0, max(5.0, float(request.query_params.get("radius", 35.0))))
        except ValueError:
            radius = 35.0

        matches = []
        for loc in self.get_queryset():
            dist = haversine_meters(lat, lng, loc.latitude, loc.longitude)
            if dist <= radius:
                loc._distance_meters = dist
                matches.append((dist, loc))

        matches.sort(key=lambda item: item[0])
        serializer = self.get_serializer([item[1] for item in matches[:25]], many=True)
        return Response(serializer.data)

    @action(detail=True, methods=["post"], permission_classes=[IsAuthenticated])
    def confirm(self, request, pk=None):
        """Community 'Still Accurate' confirmation; auto-verifies at threshold."""
        location = self.get_object()
        _, created = LocationConfirmation.objects.get_or_create(
            user=request.user,
            location=location,
        )
        if created:
            location.confirmation_count = location.confirmations.count()
            location.last_confirmed_at = timezone.now()
            if location.confirmation_count >= AUTO_VERIFY_THRESHOLD and not location.is_verified:
                location.is_verified = True
            location.save(update_fields=["confirmation_count", "last_confirmed_at", "is_verified"])

        serializer = self.get_serializer(location)
        return Response(
            {
                "confirmed": True,
                "already_confirmed": not created,
                "location": serializer.data,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], permission_classes=[IsAuthenticated])
    def visit(self, request, pk=None):
        """Increment location popularity when a user arrives or checks in."""
        location = self.get_object()
        Location.objects.filter(pk=location.pk).update(visit_count=F("visit_count") + 1)
        location.refresh_from_db()
        return Response({"visit_count": location.visit_count}, status=status.HTTP_200_OK)

    @action(detail=True, methods=["get", "post"], permission_classes=[IsAuthenticatedOrReadOnly])
    def suggestions(self, request, pk=None):
        """List or submit local name/alias improvement suggestions for a location."""
        location = self.get_object()
        if request.method == "GET":
            qs = location.edit_suggestions.select_related("suggested_by").order_by("-created_at")
            serializer = LocationEditSuggestionSerializer(qs, many=True, context={"request": request})
            return Response(serializer.data)

        if not request.user.is_authenticated:
            return Response({"error": "Authentication required."}, status=status.HTTP_401_UNAUTHORIZED)

        serializer = LocationEditSuggestionSerializer(data=request.data, context={"request": request})
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        s_name = (serializer.validated_data.get("suggested_name") or "").strip()
        s_aliases = serializer.validated_data.get("suggested_aliases") or []
        s_desc = (serializer.validated_data.get("suggested_description") or "").strip()
        if not s_name and not s_aliases and not s_desc:
            return Response(
                {"error": "Provide a suggested name, at least one alias, or a description."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        suggestion = serializer.save(
            location=location,
            suggested_by=request.user,
            upvoter_ids=[request.user.id],
        )
        # If the creator or staff submits an update, apply immediately
        if request.user.is_staff or location.created_by_id == request.user.id:
            suggestion.apply_to_location()

        return Response(
            LocationEditSuggestionSerializer(suggestion, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def upvote_suggestion(request, pk):
    """Upvote a pending name/alias edit suggestion; auto-applies at 3 unique upvotes."""
    suggestion = get_object_or_404(LocationEditSuggestion, pk=pk)
    if suggestion.status != "pending":
        return Response(
            LocationEditSuggestionSerializer(suggestion, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )

    upvoters = list(suggestion.upvoter_ids or [])
    if request.user.id not in upvoters:
        upvoters.append(request.user.id)
        suggestion.upvoter_ids = upvoters
        suggestion.save(update_fields=["upvoter_ids"])

    if len(upvoters) >= AUTO_VERIFY_THRESHOLD or request.user.is_staff:
        suggestion.apply_to_location()

    return Response(
        LocationEditSuggestionSerializer(suggestion, context={"request": request}).data,
        status=status.HTTP_200_OK,
    )


class ReviewViewSet(viewsets.ModelViewSet):
    serializer_class = ReviewSerializer
    permission_classes = [IsAuthenticatedOrReadOnly, IsOwnerOrStaffOrReadOnly]

    def get_queryset(self):
        queryset = Review.objects.select_related("user", "location").order_by("-created_at")
        location_id = self.request.query_params.get("location_id")
        if location_id:
            queryset = queryset.filter(location_id=location_id)
        return queryset

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def contributor_stats(request):
    """Return real community contribution metrics for the signed-in user."""
    user = request.user
    places_mapped = Location.objects.filter(created_by=user).count()
    verified_places = Location.objects.filter(created_by=user, is_verified=True).count()
    confirmations_given = LocationConfirmation.objects.filter(user=user).count()
    suggestions_submitted = LocationEditSuggestion.objects.filter(suggested_by=user).count()
    shortcuts_mapped = CommunityShortcut.objects.filter(created_by=user).count()
    reviews_written = Review.objects.filter(user=user).count()
    traces_contributed = GpsTrace.objects.filter(user=user).count()

    score = (
        places_mapped * 15
        + verified_places * 10
        + shortcuts_mapped * 20
        + confirmations_given * 5
        + suggestions_submitted * 8
        + reviews_written * 4
        + traces_contributed * 3
    )

    badges = []
    if places_mapped >= 1:
        badges.append("Place Mapper")
    if shortcuts_mapped >= 1:
        badges.append("Shortcut Scout")
    if confirmations_given >= 3:
        badges.append("Local Verifier")
    if score >= 50:
        badges.append("Orbit Pioneer")

    return Response(
        {
            "places_mapped": places_mapped,
            "verified_places": verified_places,
            "confirmations_given": confirmations_given,
            "suggestions_submitted": suggestions_submitted,
            "shortcuts_mapped": shortcuts_mapped,
            "reviews_written": reviews_written,
            "traces_contributed": traces_contributed,
            "contributor_score": score,
            "badges": badges,
        },
        status=status.HTTP_200_OK,
    )


# --- Phase 3: Passive Auto-Mapping, Private Zones & Community Shortcuts ---


class PrivateZoneViewSet(viewsets.ModelViewSet):
    serializer_class = PrivateZoneSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return PrivateZone.objects.filter(user=self.request.user).order_by("-created_at")

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class SavedPlaceViewSet(viewsets.ModelViewSet):
    serializer_class = SavedPlaceSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return SavedPlace.objects.filter(user=self.request.user).order_by("-created_at")

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class DwellDismissalViewSet(viewsets.ModelViewSet):
    serializer_class = DwellDismissalSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return DwellDismissal.objects.filter(user=self.request.user).order_by("-created_at")

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class CommunityShortcutViewSet(viewsets.ModelViewSet):
    serializer_class = CommunityShortcutSerializer
    permission_classes = [IsAuthenticatedOrReadOnly, IsLocationCreatorOrStaffOrReadOnly]

    def get_queryset(self):
        qs = CommunityShortcut.objects.select_related("campus", "created_by").order_by(
            "-is_verified", "-walk_count", "name"
        )
        campus_id = self.request.query_params.get("campus")
        verified_only = self.request.query_params.get("verified")
        if campus_id:
            qs = qs.filter(campus_id=campus_id)
        if verified_only == "true":
            qs = qs.filter(is_verified=True)
        return qs

    def perform_create(self, serializer):
        coords = serializer.validated_data.get("coordinates") or []
        dist = round(polyline_length_meters(coords), 1)
        walk_sec = max(20, int(round(dist / WALKING_SPEED_MPS)))
        serializer.save(
            created_by=self.request.user,
            distance_meters=dist,
            estimated_walk_seconds=walk_sec,
            walk_count=1,
            unique_walker_ids=[self.request.user.id],
            is_verified=False,
        )

    @action(detail=True, methods=["post"], permission_classes=[IsAuthenticated])
    def walk(self, request, pk=None):
        """Record walking a shortcut; auto-verifies once >= 3 unique walkers confirm it."""
        shortcut = self.get_object()
        walkers = list(shortcut.unique_walker_ids or [])
        if request.user.id not in walkers:
            walkers.append(request.user.id)
        shortcut.walk_count += 1
        shortcut.unique_walker_ids = walkers
        if len(walkers) >= AUTO_VERIFY_THRESHOLD and not shortcut.is_verified:
            shortcut.is_verified = True
        shortcut.save(update_fields=["walk_count", "unique_walker_ids", "is_verified", "updated_at"])
        return Response(self.get_serializer(shortcut).data, status=status.HTTP_200_OK)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def submit_trace(request):
    """
    Ingest a walking GPS trace from opt-in Auto-Map Mode:
    1) Clip PrivateZone points and start/end privacy buffer.
    2) Persist anonymized GpsTrace.
    3) Match against existing CommunityShortcuts (incrementing walk count & auto-verifying at 3 unique walkers)
       or detect a candidate new shortcut when >= 3 unique users walk a similar unmapped trail.
    """
    raw_coords = request.data.get("coordinates")
    duration_seconds = _safe_int(request.data.get("duration_seconds"), 0)
    campus_id = request.data.get("campus")

    if not isinstance(raw_coords, list) or len(raw_coords) < 2:
        return Response(
            {"error": "At least 2 [lng, lat] coordinates are required."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    private_zones = [
        (pz.latitude, pz.longitude, pz.radius_meters)
        for pz in PrivateZone.objects.filter(user=request.user)
    ]
    clipped = clip_trace_for_privacy(raw_coords, private_zones=private_zones, trim_meters=35.0)
    if len(clipped) < 2:
        return Response(
            {"stored": False, "reason": "Trace fell entirely inside private zones or privacy buffer."},
            status=status.HTTP_200_OK,
        )

    dist = round(polyline_length_meters(clipped), 1)
    if dist < 25.0:
        return Response(
            {"stored": False, "reason": "Trace too short (<25m) to map a walking path."},
            status=status.HTTP_200_OK,
        )

    campus = Campus.objects.filter(pk=campus_id).first() if campus_id else Campus.objects.filter(is_active=True).first()
    trace = GpsTrace.objects.create(
        user=request.user,
        campus=campus,
        coordinates=clipped,
        distance_meters=dist,
        duration_seconds=max(0, duration_seconds),
    )

    matched_shortcut = None
    for sc in CommunityShortcut.objects.filter(campus=campus):
        if polylines_overlap(clipped, sc.coordinates):
            walkers = list(sc.unique_walker_ids or [])
            if request.user.id not in walkers:
                walkers.append(request.user.id)
            sc.walk_count += 1
            sc.unique_walker_ids = walkers
            if len(walkers) >= AUTO_VERIFY_THRESHOLD:
                sc.is_verified = True
            sc.save(update_fields=["walk_count", "unique_walker_ids", "is_verified", "updated_at"])
            matched_shortcut = sc
            break

    promoted_shortcut = None
    if matched_shortcut is None and campus is not None:
        # Check recent traces by other users for an emerging community shortcut
        recent_traces = GpsTrace.objects.filter(campus=campus).exclude(pk=trace.pk).order_by("-created_at")[:80]
        matching_user_ids = {request.user.id}
        for other in recent_traces:
            if other.user_id and other.user_id not in matching_user_ids:
                if polylines_overlap(clipped, other.coordinates):
                    matching_user_ids.add(other.user_id)
        if len(matching_user_ids) >= AUTO_VERIFY_THRESHOLD:
            promoted_shortcut = CommunityShortcut.objects.create(
                campus=campus,
                name="Community Discovered Shortcut",
                description="Automatically detected from popular walking paths.",
                coordinates=clipped,
                distance_meters=dist,
                estimated_walk_seconds=max(20, int(round(dist / WALKING_SPEED_MPS))),
                walk_count=len(matching_user_ids),
                unique_walker_ids=list(matching_user_ids),
                is_verified=True,
                created_by=request.user,
            )

    return Response(
        {
            "stored": True,
            "trace": GpsTraceSerializer(trace).data,
            "matched_shortcut": CommunityShortcutSerializer(matched_shortcut).data if matched_shortcut else None,
            "promoted_shortcut": CommunityShortcutSerializer(promoted_shortcut).data if promoted_shortcut else None,
        },
        status=status.HTTP_201_CREATED,
    )


# --- Phase 4: Native Landmark-Aware Hybrid Routing ---


@api_view(["POST"])
@permission_classes([AllowAny])
def get_route(request):
    """
    Compute a localized Orbit walking route blending OSRM pedestrian paths,
    verified CommunityShortcuts, and Orbit landmark-based turn cues.
    """
    origin = request.data.get("origin") or {}
    destination = request.data.get("destination") or {}
    mode = (request.data.get("mode") or "shortcut").strip().lower()
    avoid_dark = bool(request.data.get("avoid_dark", False))
    destination_name = (request.data.get("destination_name") or "").strip()

    if mode not in {"shortcut", "paved"}:
        mode = "shortcut"

    try:
        origin_lat = float(origin.get("lat"))
        origin_lng = float(origin.get("lng"))
        dest_lat = float(destination.get("lat"))
        dest_lng = float(destination.get("lng"))
    except (TypeError, ValueError):
        return Response(
            {"error": "Valid origin {lat, lng} and destination {lat, lng} coordinates are required."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    route = compute_orbit_route(
        origin_lat=origin_lat,
        origin_lng=origin_lng,
        dest_lat=dest_lat,
        dest_lng=dest_lng,
        mode=mode,
        avoid_dark=avoid_dark,
        destination_name=destination_name,
    )
    return Response(route, status=status.HTTP_200_OK)


# --- Phase 5: Connections (Friends), Event Rooms & Live Venue Location Sharing ---


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def search_users(request):
    """Search Orbit users by username, name, or email to send connection requests."""
    q = (request.query_params.get("q") or "").strip()
    if len(q) < 2:
        return Response([], status=status.HTTP_200_OK)

    users = (
        User.objects.filter(
            Q(username__icontains=q)
            | Q(email__icontains=q)
            | Q(first_name__icontains=q)
            | Q(last_name__icontains=q)
        )
        .exclude(pk=request.user.pk)
        .select_related("profile")[:15]
    )
    return Response(PublicUserSerializer(users, many=True).data, status=status.HTTP_200_OK)


class FriendshipViewSet(viewsets.ModelViewSet):
    serializer_class = FriendshipSerializer
    permission_classes = [IsAuthenticated]
    # Friendships change only through create/respond/delete. Allowing PUT/PATCH let a
    # requester re-point an accepted friendship at any other user.
    http_method_names = ["get", "post", "delete", "head", "options"]

    def get_queryset(self):
        return (
            Friendship.objects.filter(Q(requester=self.request.user) | Q(addressee=self.request.user))
            # Someone who was blocked cannot see the block, so they cannot accept or delete it
            .filter(~Q(status="blocked") | Q(blocked_by=self.request.user))
            .select_related("requester", "addressee", "requester__profile", "addressee__profile")
            .order_by("-updated_at")
        )

    def create(self, request, *args, **kwargs):
        addressee_id = request.data.get("addressee")
        username = (request.data.get("username") or "").strip()

        target = None
        if addressee_id:
            target = User.objects.filter(pk=addressee_id).first()
        elif username:
            target = User.objects.filter(Q(username__iexact=username) | Q(email__iexact=username)).first()

        if target is None:
            return Response({"error": "User not found."}, status=status.HTTP_404_NOT_FOUND)
        if target.pk == request.user.pk:
            return Response({"error": "You cannot add yourself."}, status=status.HTTP_400_BAD_REQUEST)

        existing = Friendship.objects.filter(
            Q(requester=request.user, addressee=target) | Q(requester=target, addressee=request.user)
        ).first()
        if existing:
            if existing.status == "accepted":
                return Response({"error": "You are already connected."}, status=status.HTTP_400_BAD_REQUEST)
            if existing.status == "pending":
                return Response({"error": "A connection request is already pending."}, status=status.HTTP_400_BAD_REQUEST)
            if existing.status == "blocked":
                return Response({"error": "Cannot connect with this user."}, status=status.HTTP_403_FORBIDDEN)
            existing.requester = request.user
            existing.addressee = target
            existing.status = "pending"
            existing.save()
            return Response(self.get_serializer(existing).data, status=status.HTTP_200_OK)

        friendship = Friendship.objects.create(requester=request.user, addressee=target, status="pending")
        return Response(self.get_serializer(friendship).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def respond(self, request, pk=None):
        """Accept, decline, or block a friend request."""
        friendship = self.get_object()
        decision = (request.data.get("action") or "").strip().lower()
        if decision not in {"accept", "decline", "block"}:
            return Response(
                {"error": "Action must be one of: accept, decline, block."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if decision in {"accept", "decline"} and friendship.addressee_id != request.user.id:
            return Response(
                {"error": "Only the recipient can accept or decline this request."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if decision in {"accept", "decline"} and friendship.status != "pending":
            return Response(
                {"error": "This request is no longer waiting for an answer."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        status_map = {"accept": "accepted", "decline": "declined", "block": "blocked"}
        friendship.status = status_map[decision]
        friendship.blocked_by = request.user if decision == "block" else None
        friendship.save(update_fields=["status", "blocked_by", "updated_at"])
        return Response(self.get_serializer(friendship).data, status=status.HTTP_200_OK)


class FriendCircleViewSet(viewsets.ModelViewSet):
    serializer_class = FriendCircleSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return FriendCircle.objects.filter(owner=self.request.user).prefetch_related("members").order_by("name")

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)


class EventRoomViewSet(viewsets.ModelViewSet):
    serializer_class = EventRoomSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return (
            EventRoom.objects.filter(
                Q(host=self.request.user) | Q(participants=self.request.user),
                is_active=True,
            )
            .distinct()
            .select_related("host", "location")
            .prefetch_related("participants")
            .order_by("-starts_at")
        )

    def perform_create(self, serializer):
        event = serializer.save(host=self.request.user)
        event.participants.add(self.request.user)

    def _require_host(self, event):
        if event.host_id != self.request.user.id and not self.request.user.is_staff:
            raise PermissionDenied("Only the event host can change or delete this event.")

    def perform_update(self, serializer):
        self._require_host(serializer.instance)
        serializer.save()

    def perform_destroy(self, instance):
        self._require_host(instance)
        instance.delete()

    @action(detail=False, methods=["post"], permission_classes=[IsAuthenticated])
    def join(self, request):
        """Join an Event / Party Venue Room via its invite_code."""
        code = (request.data.get("invite_code") or "").strip().upper()
        if not code:
            return Response({"error": "Invite code is required."}, status=status.HTTP_400_BAD_REQUEST)
        event = EventRoom.objects.filter(invite_code__iexact=code, is_active=True).first()
        if not event:
            return Response({"error": "Event room not found or no longer active."}, status=status.HTTP_404_NOT_FOUND)
        event.participants.add(request.user)
        return Response(self.get_serializer(event).data, status=status.HTTP_200_OK)

    @action(
        detail=False,
        methods=["get"],
        url_path=r"preview/(?P<invite_code>[^/.]+)",
        permission_classes=[AllowAny],
    )
    def preview(self, request, invite_code=None):
        """Lightweight guest-friendly preview for WhatsApp/shared event links (exposes venue only, not live pins)."""
        event = EventRoom.objects.filter(invite_code__iexact=invite_code, is_active=True).first()
        if not event:
            return Response({"error": "Event not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(
            {
                "id": event.id,
                "title": event.title,
                "description": event.description,
                "venue_name": event.venue_name,
                "latitude": event.latitude,
                "longitude": event.longitude,
                "starts_at": event.starts_at,
                "ends_at": event.ends_at,
                "invite_code": event.invite_code,
                "host_name": event.host.get_full_name() or event.host.username,
                "participant_count": event.participants.count(),
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["get"], permission_classes=[IsAuthenticated])
    def live(self, request, pk=None):
        """Return currently active live location sessions for participants inside this Event Room."""
        event = self.get_object()
        now = timezone.now()
        stale_cutoff = now - timedelta(minutes=10)
        sessions = (
            LiveShareSession.objects.filter(
                event=event,
                is_active=True,
                expires_at__gt=now,
                last_latitude__isnull=False,
                last_longitude__isnull=False,
            )
            .filter(Q(last_updated_at__gte=stale_cutoff) | Q(last_updated_at__isnull=True))
            .select_related("user", "user__profile", "event")
        )
        return Response(LiveShareSessionSerializer(sessions, many=True).data, status=status.HTTP_200_OK)


class LiveShareSessionViewSet(viewsets.ModelViewSet):
    serializer_class = LiveShareSessionSerializer
    permission_classes = [IsAuthenticated]
    # Sessions are started via create() and ended via stop(); PUT/PATCH would bypass
    # the event-membership check and the 12-hour expiry cap.
    http_method_names = ["get", "post", "delete", "head", "options"]

    def get_queryset(self):
        return LiveShareSession.objects.filter(user=self.request.user).select_related("event", "circle").order_by("-created_at")

    def create(self, request, *args, **kwargs):
        """Start a time-boxed live location sharing session."""
        scope = (request.data.get("scope") or "friends").strip().lower()
        if scope not in {"friends", "circle", "event"}:
            return Response({"error": "Invalid scope."}, status=status.HTTP_400_BAD_REQUEST)

        duration_minutes = _safe_int(request.data.get("duration_minutes"), 60)
        duration_minutes = max(10, min(720, duration_minutes))
        expires_at = timezone.now() + timedelta(minutes=duration_minutes)

        event = None
        circle = None
        if scope == "event":
            event_id = request.data.get("event")
            event = EventRoom.objects.filter(
                pk=event_id,
                is_active=True,
            ).filter(Q(host=request.user) | Q(participants=request.user)).first()
            if not event:
                return Response({"error": "Join this event before sharing live in it."}, status=status.HTTP_400_BAD_REQUEST)
            if event.ends_at > timezone.now():
                expires_at = min(expires_at, event.ends_at)
        elif scope == "circle":
            circle_id = request.data.get("circle")
            circle = FriendCircle.objects.filter(pk=circle_id, owner=request.user).first()
            if not circle:
                return Response({"error": "Friend circle not found."}, status=status.HTTP_400_BAD_REQUEST)

        # Deactivate prior sessions of the same scope for cleanliness
        LiveShareSession.objects.filter(user=request.user, scope=scope, is_active=True).update(is_active=False)

        session = LiveShareSession.objects.create(
            user=request.user,
            scope=scope,
            event=event,
            circle=circle,
            expires_at=expires_at,
            is_active=True,
            micro_zone=(request.data.get("micro_zone") or "").strip()[:80],
        )
        return Response(self.get_serializer(session).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["post"])
    def ping(self, request):
        """Update the user's live coordinates/micro-zone on all active sessions and broadcast over WebSockets."""
        try:
            lat = float(request.data.get("latitude"))
            lng = float(request.data.get("longitude"))
        except (TypeError, ValueError):
            return Response({"error": "Valid latitude and longitude are required."}, status=status.HTTP_400_BAD_REQUEST)

        accuracy = request.data.get("accuracy")
        heading = request.data.get("heading")
        micro_zone = request.data.get("micro_zone")

        now = timezone.now()
        active_sessions = list(
            LiveShareSession.objects.filter(user=request.user, is_active=True, expires_at__gt=now).select_related("event", "circle")
        )
        if not active_sessions:
            return Response({"active": False, "updated": 0}, status=status.HTTP_200_OK)

        for sess in active_sessions:
            sess.last_latitude = lat
            sess.last_longitude = lng
            sess.last_accuracy = _safe_float(accuracy) if accuracy is not None else sess.last_accuracy
            sess.last_heading = _safe_float(heading) if heading is not None else sess.last_heading
            if micro_zone is not None:
                sess.micro_zone = str(micro_zone).strip()[:80]
            sess.last_updated_at = now
            sess.save(
                update_fields=[
                    "last_latitude",
                    "last_longitude",
                    "last_accuracy",
                    "last_heading",
                    "micro_zone",
                    "last_updated_at",
                ]
            )

            serialized = self.get_serializer(sess).data
            msg = {"event": "location_update", "session": serialized}
            if sess.event_id:
                _broadcast_live_event(f"event_{sess.event_id}", msg)
            if sess.scope == "friends":
                for friend_id in _accepted_friend_ids(request.user):
                    _broadcast_live_event(f"user_{friend_id}", msg)
            elif sess.scope == "circle" and sess.circle_id:
                for member_id in sess.circle.members.values_list("id", flat=True):
                    _broadcast_live_event(f"user_{member_id}", msg)

        return Response(
            {
                "active": True,
                "updated": len(active_sessions),
                "sessions": self.get_serializer(active_sessions, many=True).data,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=False, methods=["post"])
    def stop(self, request):
        """Ghost Mode kill switch: immediately stop all active live location shares."""
        active_sessions = list(LiveShareSession.objects.filter(user=request.user, is_active=True))
        for sess in active_sessions:
            sess.is_active = False
            sess.save(update_fields=["is_active"])
            msg = {"event": "share_stopped", "user_id": request.user.id, "session_id": sess.id}
            if sess.event_id:
                _broadcast_live_event(f"event_{sess.event_id}", msg)
            if sess.scope == "friends":
                for friend_id in _accepted_friend_ids(request.user):
                    _broadcast_live_event(f"user_{friend_id}", msg)
            elif sess.scope == "circle" and sess.circle_id:
                for member_id in sess.circle.members.values_list("id", flat=True):
                    _broadcast_live_event(f"user_{member_id}", msg)

        return Response({"stopped": len(active_sessions)}, status=status.HTTP_200_OK)

    @action(detail=False, methods=["get"])
    def friends(self, request):
        """Return all currently live friend/event sessions visible to the authenticated user."""
        now = timezone.now()
        stale_cutoff = now - timedelta(minutes=10)
        friend_ids = _accepted_friend_ids(request.user)
        user_event_ids = list(
            EventRoom.objects.filter(
                Q(host=request.user) | Q(participants=request.user),
                is_active=True,
            ).values_list("id", flat=True)
        )

        qs = (
            LiveShareSession.objects.filter(
                is_active=True,
                expires_at__gt=now,
                last_latitude__isnull=False,
                last_longitude__isnull=False,
            )
            .filter(Q(last_updated_at__gte=stale_cutoff) | Q(last_updated_at__isnull=True))
            .exclude(user=request.user)
            .filter(
                Q(scope="friends", user_id__in=friend_ids)
                | Q(scope="circle", circle__members=request.user)
                | Q(scope="event", event_id__in=user_event_ids)
            )
            .distinct()
            .select_related("user", "user__profile", "event")
        )
        return Response(self.get_serializer(qs, many=True).data, status=status.HTTP_200_OK)


# --- Google OAuth Login ---


class GoogleTokenAudienceError(Exception):
    pass


def _get_json(url: str, headers: dict | None = None) -> dict:
    req = urllib.request.Request(url, headers=headers or {})
    with urllib.request.urlopen(req, timeout=10) as response:
        return json.loads(response.read().decode("utf-8"))


def _fetch_google_userinfo(access_token: str) -> dict:
    """
    Validate a Google access token and return the user's profile.

    tokeninfo tells us which OAuth client the token was issued to. Without this check,
    an access token minted for *any* Google app the user signed into could be replayed here.
    """
    tokeninfo = _get_json(
        f"{GOOGLE_TOKENINFO_URL}?access_token={urllib.parse.quote(access_token)}"
    )
    expected_client_id = getattr(settings, "GOOGLE_OAUTH_CLIENT_ID", "")
    if expected_client_id:
        if expected_client_id not in {tokeninfo.get("aud"), tokeninfo.get("azp")}:
            raise GoogleTokenAudienceError("Token was not issued for this application.")
    elif not settings.DEBUG:
        raise GoogleTokenAudienceError("GOOGLE_OAUTH_CLIENT_ID is not configured on the server.")
    else:
        logger.warning("GOOGLE_OAUTH_CLIENT_ID is unset; skipping token audience check (DEBUG only).")

    userinfo = _get_json(GOOGLE_USERINFO_URL, {"Authorization": f"Bearer {access_token}"})
    if userinfo.get("sub") != tokeninfo.get("sub"):
        raise GoogleTokenAudienceError("Token subject mismatch.")
    return userinfo


def _generate_unique_username(email: str) -> str:
    base = re.sub(r"[^a-zA-Z0-9._-]", "", email.split("@")[0])[:120] or "student"
    candidate = base
    while User.objects.filter(username=candidate).exists():
        candidate = f"{base}_{uuid.uuid4().hex[:6]}"
    return candidate


class GoogleLogin(APIView):
    """Verify a Google OAuth2 access token and issue a unified Bearer AuthToken."""

    permission_classes = [AllowAny]

    def post(self, request, *args, **kwargs):
        access_token = request.data.get("access_token")
        if not access_token:
            return Response(
                {"error": "Access token is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            userinfo = _fetch_google_userinfo(access_token)
        except GoogleTokenAudienceError:
            return Response(
                {"error": "This Google token was not issued for Orbit."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        except urllib.error.HTTPError:
            return Response(
                {"error": "Invalid or expired Google access token."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        except Exception:
            return Response(
                {"error": "Failed to verify Google access token."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        google_id = userinfo.get("sub")
        email = (userinfo.get("email") or "").strip().lower()
        if not google_id or not email:
            return Response(
                {"error": "Google account did not return a valid email and subject ID."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        email_verified = str(userinfo.get("email_verified", "")).lower() == "true"
        user = User.objects.filter(google_id=google_id).first()
        if user is None:
            existing = User.objects.filter(email__iexact=email).first()
            if existing is not None:
                # Only link an existing account by email when Google vouches for the address.
                if not email_verified:
                    return Response(
                        {"error": "Your Google email address is not verified."},
                        status=status.HTTP_403_FORBIDDEN,
                    )
                user = existing
        if user is None:
            user = User.objects.create_user(
                username=_generate_unique_username(email),
                email=email,
                first_name=userinfo.get("given_name", ""),
                last_name=userinfo.get("family_name", ""),
                google_id=google_id,
            )
            user.set_unusable_password()
            user.save(update_fields=["password"])
        elif not user.google_id:
            user.google_id = google_id
            user.save(update_fields=["google_id"])

        profile, _ = UserProfile.objects.get_or_create(user=user)
        updated_fields = []
        if not profile.university_email:
            profile.university_email = email
            updated_fields.append("university_email")
        picture = userinfo.get("picture", "")
        if picture and not profile.profile_picture:
            profile.profile_picture = picture
            updated_fields.append("profile_picture")
        if updated_fields:
            profile.save(update_fields=updated_fields)

        auth_token = AuthToken.issue_for_user(user)
        profile_serializer = UserProfileSerializer(profile)

        return Response(
            {
                "message": "Google login successful",
                "token": auth_token.token,
                "user": profile_serializer.data,
                "expires_at": auth_token.expires_at.isoformat(),
            },
            status=status.HTTP_200_OK,
        )
