from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    CampusViewSet,
    CommunityShortcutViewSet,
    DwellDismissalViewSet,
    EventRoomViewSet,
    FriendCircleViewSet,
    FriendshipViewSet,
    GoogleLogin,
    LiveShareSessionViewSet,
    LocationViewSet,
    PrivateZoneViewSet,
    SavedPlaceViewSet,
    ReviewViewSet,
    contributor_stats,
    get_route,
    search_users,
    submit_trace,
    upvote_suggestion,
)

router = DefaultRouter()
router.register(r"campuses", CampusViewSet, basename="campus")
router.register(r"zones", CampusViewSet, basename="zone")
router.register(r"locations", LocationViewSet, basename="location")
router.register(r"reviews", ReviewViewSet, basename="review")
router.register(r"private-zones", PrivateZoneViewSet, basename="private-zone")
router.register(r"saved-places", SavedPlaceViewSet, basename="saved-place")
router.register(r"dwell-dismissals", DwellDismissalViewSet, basename="dwell-dismissal")
router.register(r"shortcuts", CommunityShortcutViewSet, basename="shortcut")
router.register(r"friends", FriendshipViewSet, basename="friendship")
router.register(r"circles", FriendCircleViewSet, basename="friend-circle")
router.register(r"events", EventRoomViewSet, basename="event-room")
router.register(r"live-shares", LiveShareSessionViewSet, basename="live-share")

urlpatterns = [
    path("", include(router.urls)),
    path("auth/google/", GoogleLogin.as_view(), name="google_login"),
    path("routes/", get_route, name="get_route"),
    path("traces/", submit_trace, name="submit_trace"),
    path("suggestions/<int:pk>/upvote/", upvote_suggestion, name="upvote_suggestion"),
    path("user/stats/", contributor_stats, name="contributor_stats"),
    path("users/search/", search_users, name="search_users"),
]
