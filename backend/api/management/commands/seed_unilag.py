import requests
from django.core.management.base import BaseCommand
from django.utils import timezone

from api.models import Campus, CommunityShortcut, Location
from api.unilag_places import OLD_GUESSES, RETIRED_SHORTCUTS, UNILAG_LOCATIONS

UNILAG_ZONE = {
    "name": "University of Lagos (UNILAG Akoka)",
    "slug": "unilag-akoka",
    "description": "University of Lagos main campus in Akoka, Yaba — Orbit Zone 0 pilot community.",
    "latitude": 6.5158,
    "longitude": 3.3898,
    "radius": 1800.0,
    "boundary": [
        [3.3805, 6.5095],
        [3.4045, 6.5095],
        [3.4045, 6.5250],
        [3.3805, 6.5250],
        [3.3805, 6.5095],
    ],
}


class Command(BaseCommand):
    help = "Seed UNILAG Akoka zone, verified student landmarks/aliases, shortcuts, and optional live OSM POIs."

    def add_arguments(self, parser):
        parser.add_argument(
            "--fetch-osm",
            action="store_true",
            help="Also query the public OpenStreetMap Overpass API for additional UNILAG POIs.",
        )
        parser.add_argument(
            "--mark-verified",
            action="store_true",
            help=(
                "Mark seeded landmarks and shortcuts as community-verified. Only use this after "
                "the coordinates have been checked on the ground; otherwise they start unverified."
            ),
        )

    def handle(self, *args, **options):
        trusted = options["mark_verified"]
        campus, created = Campus.objects.update_or_create(
            slug=UNILAG_ZONE["slug"],
            defaults={
                "name": UNILAG_ZONE["name"],
                "description": UNILAG_ZONE["description"],
                "latitude": UNILAG_ZONE["latitude"],
                "longitude": UNILAG_ZONE["longitude"],
                "radius": UNILAG_ZONE["radius"],
                "boundary": UNILAG_ZONE["boundary"],
                "is_active": True,
            },
        )
        action = "Created" if created else "Updated"
        self.stdout.write(self.style.SUCCESS(f"{action} zone: {campus.name}"))

        created, corrected, removed = self._sync_places(campus, trusted)
        self.stdout.write(
            self.style.SUCCESS(
                f"UNILAG places: {created} added, {corrected} moved to their real position, "
                f"{removed} removed because their position is not known."
            )
        )

        CommunityShortcut.objects.filter(
            campus=campus, name__in=RETIRED_SHORTCUTS, walk_count=0, created_by=None
        ).delete()

        if options["fetch_osm"]:
            self._import_from_overpass(campus)

    def _sync_places(self, campus: Campus, trusted: bool) -> tuple[int, int, int]:
        """Safe to run on every start: never touches a place that people have moved or renamed."""
        existing = list(Location.objects.filter(campus=campus))
        known = {loc.name: loc for loc in existing}
        aliases = {alias for loc in existing for alias in (loc.aliases or [])}
        created = corrected = removed = 0

        def on_old_guess(loc: Location) -> bool:
            guess = OLD_GUESSES.get(loc.name)
            return (
                guess is not None
                and abs(loc.latitude - guess[0]) < 1e-6
                and abs(loc.longitude - guess[1]) < 1e-6
            )

        for item in UNILAG_LOCATIONS:
            loc = known.get(item["name"])
            if loc is None:
                # A renamed place keeps its first name as an alias
                if item["name"] in OLD_GUESSES and item["name"] in aliases:
                    continue
                Location.objects.create(
                    campus=campus,
                    **{key: value for key, value in item.items() if key != "osm"},
                    is_verified=trusted,
                    last_confirmed_at=timezone.now() if trusted else None,
                )
                created += 1
            elif on_old_guess(loc):
                loc.latitude = item["latitude"]
                loc.longitude = item["longitude"]
                loc.description = item["description"]
                loc.save(update_fields=["latitude", "longitude", "description", "updated_at"])
                corrected += 1

        current = {item["name"] for item in UNILAG_LOCATIONS}
        for loc in existing:
            if loc.name in current or not on_old_guess(loc):
                continue
            if loc.confirmation_count or loc.reviews.exists() or loc.events.exists():
                continue
            loc.delete()
            removed += 1
        return created, corrected, removed

    def _import_from_overpass(self, campus: Campus):
        query = """
        [out:json][timeout:20];
        (
          node["name"](6.5085,3.3820,6.5235,3.4025);
          way["name"]["building"](6.5085,3.3820,6.5235,3.4025);
        );
        out center 100;
        """
        self.stdout.write("Querying OpenStreetMap Overpass API for UNILAG Akoka...")
        try:
            resp = requests.post(
                "https://overpass-api.de/api/interpreter",
                data={"data": query},
                timeout=25,
                headers={"User-Agent": "OrbitMapSeeder/1.0"},
            )
            resp.raise_for_status()
            elements = resp.json().get("elements", [])
        except Exception as exc:
            self.stdout.write(self.style.WARNING(f"Overpass import skipped: {exc}"))
            return

        imported = 0
        for elem in elements:
            tags = elem.get("tags", {})
            name = (tags.get("name") or "").strip()
            if not name:
                continue
            lat = elem.get("lat") or (elem.get("center") or {}).get("lat")
            lng = elem.get("lon") or (elem.get("center") or {}).get("lon")
            if lat is None or lng is None:
                continue
            if Location.objects.filter(campus=campus, name__iexact=name).exists():
                continue

            loc_type = "other"
            amenity = tags.get("amenity", "")
            building = tags.get("building", "")
            if amenity in {"restaurant", "fast_food", "cafe"}:
                loc_type = "eatery"
            elif amenity == "library":
                loc_type = "library"
            elif building in {"dormitory", "residential"} or "hall" in name.lower():
                loc_type = "hostel"
            elif "faculty" in name.lower() or "department" in name.lower():
                loc_type = "lecture_hall"
            elif amenity in {"bus_station", "taxi"} or tags.get("highway") == "bus_stop":
                loc_type = "transport_stop"

            Location.objects.create(
                campus=campus,
                name=name,
                official_name=name,
                aliases=[a for a in [tags.get("short_name"), tags.get("alt_name")] if a],
                latitude=float(lat),
                longitude=float(lng),
                type=loc_type,
                description=tags.get("description", "Imported from OpenStreetMap"),
                is_verified=False,
            )
            imported += 1

        self.stdout.write(self.style.SUCCESS(f"Imported {imported} additional POIs from OpenStreetMap."))
