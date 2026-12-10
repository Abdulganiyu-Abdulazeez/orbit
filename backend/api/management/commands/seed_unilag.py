import requests
from django.core.management.base import BaseCommand
from django.utils import timezone

from api.geo import polyline_length_meters
from api.models import Campus, CommunityShortcut, Location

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

# Real UNILAG Akoka campus landmarks with student-used local names and aliases
UNILAG_LOCATIONS = [
    {
        "name": "UNILAG Main Gate (First Gate)",
        "official_name": "University of Lagos Main Entrance",
        "aliases": ["First Gate", "Main Gate", "Unilag Gate", "Abule Oja Gate"],
        "type": "gate",
        "latitude": 6.5176,
        "longitude": 3.3842,
        "description": "Primary entry point into UNILAG Akoka from University Road with campus shuttles and cab park.",
    },
    {
        "name": "Second Gate (Onike Gate)",
        "official_name": "UNILAG Onike / Iwaya Gate",
        "aliases": ["Second Gate", "Onike Gate", "Iwaya Gate", "Back Gate"],
        "type": "gate",
        "latitude": 6.5089,
        "longitude": 3.3879,
        "description": "Southern campus entrance connecting Onike, Iwaya, and Faculty of Education.",
    },
    {
        "name": "Senate House",
        "official_name": "University of Lagos Senate Building",
        "aliases": ["Senate", "Senate Building", "Admin Block", "VC Office"],
        "type": "facility",
        "latitude": 6.5194,
        "longitude": 3.3988,
        "description": "Iconic 11-storey central administrative tower near the lagoon front.",
    },
    {
        "name": "Main Library",
        "official_name": "University of Lagos Main Library",
        "aliases": ["Main Lib", "Unilag Library", "Library"],
        "type": "library",
        "latitude": 6.5197,
        "longitude": 3.3976,
        "description": "Central university library next to Senate House and Faculty of Arts.",
    },
    {
        "name": "Main Auditorium (J.F. Ade Ajayi)",
        "official_name": "J.F. Ade Ajayi Auditorium",
        "aliases": ["Main Aud", "Aud", "Ade Ajayi Auditorium", "Main Auditorium"],
        "type": "venue",
        "latitude": 6.5186,
        "longitude": 3.3978,
        "description": "Major campus event hall for convocations, concerts, symposiums, and student shows.",
    },
    {
        "name": "Multipurpose Hall (Jelili)",
        "official_name": "Jelili Adebisi Omotola Hall",
        "aliases": ["Multi-P", "Multipurpose", "Jelili Hall", "Omotola Hall"],
        "type": "venue",
        "latitude": 6.5162,
        "longitude": 3.3894,
        "description": "Popular indoor event venue for dinners, trade fairs, exhibitions, and concerts.",
    },
    {
        "name": "New Hall",
        "official_name": "New Hall Complex (Fagunwa, Makama, Eni Njoku, Sodeinde)",
        "aliases": ["New Hall", "New Hall Car Park", "NH", "New Hall Bus Stop"],
        "type": "hostel",
        "latitude": 6.5150,
        "longitude": 3.3905,
        "description": "Major student hostel cluster, shuttle hub, eateries, and student hangout square.",
    },
    {
        "name": "Moremi Hall",
        "official_name": "Queen Moremi Hall",
        "aliases": ["Moremi", "Moremi Hostel", "Moremi Car Park"],
        "type": "hostel",
        "latitude": 6.5167,
        "longitude": 3.3932,
        "description": "Female undergraduate hall of residence centrally located near Love Garden and CITS.",
    },
    {
        "name": "Mariere Hall",
        "official_name": "Chief Samuel Jereton Mariere Hall",
        "aliases": ["Mariere", "Mariere Hostel"],
        "type": "hostel",
        "latitude": 6.5177,
        "longitude": 3.3951,
        "description": "Male undergraduate hostel near Faculty of Engineering and Arts.",
    },
    {
        "name": "Jaja Hall",
        "official_name": "King Jaja Hall",
        "aliases": ["Jaja", "King Jaja", "Jaja Hostel"],
        "type": "hostel",
        "latitude": 6.5184,
        "longitude": 3.3937,
        "description": "Male undergraduate hall of residence close to Sports Centre and Mariere.",
    },
    {
        "name": "Biobaku Hall",
        "official_name": "Saburi Biobaku Hall",
        "aliases": ["Biobaku", "Biobaku Hostel"],
        "type": "hostel",
        "latitude": 6.5142,
        "longitude": 3.3867,
        "description": "Male hall of residence close to Faculty of Education and First Gate road.",
    },
    {
        "name": "Queen Amina Hall",
        "official_name": "Queen Amina Hall",
        "aliases": ["Amina", "Amina Hall", "Amina Hostel"],
        "type": "hostel",
        "latitude": 6.5137,
        "longitude": 3.3886,
        "description": "Female undergraduate hall situated near Biobaku and New Hall axis.",
    },
    {
        "name": "Faculty of Science (Fac Sci)",
        "official_name": "Faculty of Science Complex",
        "aliases": ["Fac Sci", "Science", "LT 018", "LT 026", "Science Complex"],
        "type": "lecture_hall",
        "latitude": 6.5152,
        "longitude": 3.3977,
        "description": "Houses Computer Science, Math, Physics, Chemistry, Botany, Zoology, and large lecture theatres.",
    },
    {
        "name": "Faculty of Engineering",
        "official_name": "Faculty of Engineering",
        "aliases": ["Engineering", "Fac Eng", "Engr", "Systems Engineering"],
        "type": "lecture_hall",
        "latitude": 6.5173,
        "longitude": 3.3968,
        "description": "Engineering lecture rooms, labs, and Julius Berger Auditorium.",
    },
    {
        "name": "Faculty of Arts",
        "official_name": "Faculty of Arts",
        "aliases": ["Arts", "Fac Arts", "Arts Block", "Creative Arts"],
        "type": "lecture_hall",
        "latitude": 6.5189,
        "longitude": 3.3964,
        "description": "Humanities and Creative Arts lecture theatres near Main Library.",
    },
    {
        "name": "Faculty of Social Sciences (FSS)",
        "official_name": "Faculty of Social Sciences",
        "aliases": ["FSS", "Social Sciences", "Mass Comm", "Economics"],
        "type": "lecture_hall",
        "latitude": 6.5159,
        "longitude": 3.3950,
        "description": "Home to Mass Communication, Economics, Political Science, Sociology, and Geography.",
    },
    {
        "name": "Faculty of Law",
        "official_name": "Faculty of Law",
        "aliases": ["Law", "Law Annex", "Fac Law"],
        "type": "lecture_hall",
        "latitude": 6.5180,
        "longitude": 3.3984,
        "description": "Faculty of Law lecture halls and Taslim Elias Law Library.",
    },
    {
        "name": "Faculty of Education",
        "official_name": "Faculty of Education",
        "aliases": ["Education", "Fac Edu", "Edu"],
        "type": "lecture_hall",
        "latitude": 6.5123,
        "longitude": 3.3865,
        "description": "Located along the western campus corridor near Biobaku and Second Gate.",
    },
    {
        "name": "CITS",
        "official_name": "Centre for Information Technology and Systems",
        "aliases": ["CITS", "CBT Centre", "ICT Centre", "Unilag CITS"],
        "type": "facility",
        "latitude": 6.5169,
        "longitude": 3.3917,
        "description": "Campus IT hub, CBT exam halls, student portal support, and ID card unit.",
    },
    {
        "name": "Love Garden",
        "official_name": "UNILAG Botanical / Love Garden",
        "aliases": ["Love Garden", "LG", "Garden"],
        "type": "hangout",
        "latitude": 6.5182,
        "longitude": 3.3961,
        "description": "Popular open green hangout, study lawn, and landmark shortcut hub between Arts, Senate, and hostels.",
    },
    {
        "name": "Lagoon Front",
        "official_name": "UNILAG Lagoon Front Promenade",
        "aliases": ["Lagoon Front", "Lagoon", "Waterfront"],
        "type": "hangout",
        "latitude": 6.5174,
        "longitude": 3.4008,
        "description": "Scenic waterside relaxation spot and popular student meetup location behind Senate & Science.",
    },
    {
        "name": "UNILAG Sports Centre",
        "official_name": "University of Lagos Sports Complex",
        "aliases": ["Sports Centre", "Stadium", "Indoor Sports Hall", "Sports Complex"],
        "type": "venue",
        "latitude": 6.5194,
        "longitude": 3.3927,
        "description": "Main stadium, track, indoor hall, and site of major campus concerts and festivals.",
    },
    {
        "name": "UNILAG Medical Centre",
        "official_name": "University of Lagos Medical Centre",
        "aliases": ["Med Centre", "Clinic", "Health Centre", "Unilag Hospital"],
        "type": "facility",
        "latitude": 6.5159,
        "longitude": 3.3878,
        "description": "24/7 campus clinic and student health services.",
    },
    {
        "name": "Yem Yem Supermarket",
        "official_name": "Yem-Yem Shopping Plaza",
        "aliases": ["Yem Yem", "YemYem", "Supermarket"],
        "type": "eatery",
        "latitude": 6.5153,
        "longitude": 3.3916,
        "description": "Go-to student grocery, snacks, and food spot right beside New Hall.",
    },
    {
        "name": "Main Gate Cab & Shuttle Park",
        "official_name": "UNILAG Campus Shuttle Terminal",
        "aliases": ["Cab Park", "Shuttle Park", "Bus Stop", "First Gate Park"],
        "type": "transport_stop",
        "latitude": 6.5174,
        "longitude": 3.3852,
        "description": "Main boarding point for campus cab shuttles heading to New Hall, Faculty of Science, and Senate.",
    },
]

UNILAG_SHORTCUTS = [
    {
        "name": "Moremi → New Hall Footpath",
        "description": "Fast pedestrian cut-through connecting Moremi Hall, Yem Yem, and New Hall square.",
        "coordinates": [[3.3932, 6.5167], [3.3923, 6.5160], [3.3916, 6.5153], [3.3905, 6.5150]],
        "is_well_lit": True,
        "daytime_only": False,
    },
    {
        "name": "New Hall → CITS → Love Garden Shortcut",
        "description": "Student walking trail cutting from New Hall past CITS straight to Love Garden & Arts.",
        "coordinates": [
            [3.3905, 6.5150],
            [3.3917, 6.5169],
            [3.3938, 6.5176],
            [3.3961, 6.5182],
        ],
        "is_well_lit": True,
        "daytime_only": False,
    },
    {
        "name": "FSS → Faculty of Science Back Walkway",
        "description": "Direct paved & shaded walkway linking FSS to Fac Sci without looping around the main drive.",
        "coordinates": [[3.3950, 6.5159], [3.3963, 6.5155], [3.3977, 6.5152]],
        "is_well_lit": True,
        "daytime_only": False,
    },
    {
        "name": "Faculty of Science → Lagoon Front Path",
        "description": "Quiet daytime cut-through from Science complex straight to Lagoon Front promenade.",
        "coordinates": [[3.3977, 6.5152], [3.3992, 6.5163], [3.4008, 6.5174]],
        "is_well_lit": False,
        "daytime_only": True,
    },
    {
        "name": "Main Gate → Multipurpose → New Hall Walk",
        "description": "Direct pedestrian route from First Gate shuttle park past Med Centre and Multipurpose Hall.",
        "coordinates": [
            [3.3842, 6.5176],
            [3.3852, 6.5174],
            [3.3878, 6.5159],
            [3.3894, 6.5162],
            [3.3905, 6.5150],
        ],
        "is_well_lit": True,
        "daytime_only": False,
    },
]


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

        created_locs = 0
        updated_locs = 0
        for item in UNILAG_LOCATIONS:
            _, was_created = Location.objects.update_or_create(
                campus=campus,
                name=item["name"],
                defaults={
                    "official_name": item["official_name"],
                    "aliases": item["aliases"],
                    "type": item["type"],
                    "latitude": item["latitude"],
                    "longitude": item["longitude"],
                    "description": item["description"],
                    "is_verified": trusted,
                    "confirmation_count": 0,
                    "last_confirmed_at": timezone.now() if trusted else None,
                    "status": "active",
                },
            )
            if was_created:
                created_locs += 1
            else:
                updated_locs += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"UNILAG landmarks synced: {created_locs} created, {updated_locs} updated."
            )
        )

        created_shortcuts = 0
        for sc in UNILAG_SHORTCUTS:
            dist = round(polyline_length_meters(sc["coordinates"]), 1)
            walk_sec = max(30, int(dist / 1.35))
            _, was_created = CommunityShortcut.objects.update_or_create(
                campus=campus,
                name=sc["name"],
                defaults={
                    "description": sc["description"],
                    "coordinates": sc["coordinates"],
                    "distance_meters": dist,
                    "estimated_walk_seconds": walk_sec,
                    "walk_count": 0,
                    "is_well_lit": sc["is_well_lit"],
                    "daytime_only": sc["daytime_only"],
                    "is_verified": trusted,
                },
            )
            if was_created:
                created_shortcuts += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"UNILAG shortcuts synced: {created_shortcuts} created ({len(UNILAG_SHORTCUTS)} total)."
            )
        )

        if options["fetch_osm"]:
            self._import_from_overpass(campus)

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
