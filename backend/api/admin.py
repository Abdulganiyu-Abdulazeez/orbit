from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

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
    Review,
    User,
)

admin.site.register(User, UserAdmin)


@admin.register(Campus)
class CampusAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "latitude", "longitude", "radius", "is_active")
    search_fields = ("name", "slug")


@admin.register(Location)
class LocationAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "campus",
        "type",
        "status",
        "is_verified",
        "confirmation_count",
        "visit_count",
        "created_by",
    )
    list_filter = ("type", "status", "is_verified", "campus")
    search_fields = ("name", "official_name")


@admin.register(Review)
class ReviewAdmin(admin.ModelAdmin):
    list_display = ("location", "user", "rating", "created_at")
    list_filter = ("rating", "created_at")
    search_fields = ("location__name", "user__username", "comment")


@admin.register(LocationEditSuggestion)
class LocationEditSuggestionAdmin(admin.ModelAdmin):
    list_display = ("location", "suggested_by", "suggested_name", "status", "created_at")
    list_filter = ("status", "created_at")
    actions = ["approve_suggestions"]

    @admin.action(description="Approve selected suggestions and apply to location")
    def approve_suggestions(self, request, queryset):
        for suggestion in queryset.filter(status="pending"):
            suggestion.apply_to_location()


@admin.register(CommunityShortcut)
class CommunityShortcutAdmin(admin.ModelAdmin):
    list_display = ("name", "campus", "distance_meters", "walk_count", "is_well_lit", "is_verified")
    list_filter = ("campus", "is_verified", "is_well_lit", "daytime_only")
    search_fields = ("name",)


@admin.register(EventRoom)
class EventRoomAdmin(admin.ModelAdmin):
    list_display = ("title", "venue_name", "host", "invite_code", "starts_at", "ends_at", "is_active")
    list_filter = ("is_active",)
    search_fields = ("title", "venue_name", "invite_code")


@admin.register(LiveShareSession)
class LiveShareSessionAdmin(admin.ModelAdmin):
    list_display = ("user", "scope", "event", "is_active", "expires_at", "micro_zone", "last_updated_at")
    list_filter = ("scope", "is_active")


admin.site.register(LocationConfirmation)
admin.site.register(PrivateZone)
admin.site.register(DwellDismissal)
admin.site.register(GpsTrace)
admin.site.register(Friendship)
admin.site.register(FriendCircle)
