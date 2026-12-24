from datetime import timedelta
from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from auth_api.models import AuthToken

from .geo import haversine_meters
from .models import Campus, CommunityShortcut, Location

User = get_user_model()


class BackendAuthAndApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.campus = Campus.objects.create(
            name="UNILAG Akoka",
            slug="unilag-test",
            latitude=6.5158,
            longitude=3.3898,
            radius=1800.0,
        )
        self.location = Location.objects.create(
            campus=self.campus,
            name="Main Library",
            official_name="UNILAG Main Library",
            aliases=["Main Lib", "CL"],
            latitude=6.5197,
            longitude=3.3976,
            type="library",
            is_verified=True,
        )
        self.shortcut = CommunityShortcut.objects.create(
            campus=self.campus,
            name="Moremi -> New Hall Footpath",
            coordinates=[[3.3932, 6.5167], [3.3916, 6.5153], [3.3905, 6.5150]],
            distance_meters=340.0,
            estimated_walk_seconds=250,
            walk_count=5,
            is_well_lit=True,
            daytime_only=False,
            is_verified=True,
        )

    def _google_login_and_get_token(self, email, first_name="Test"):
        sub = f"google-sub-{email.split('@')[0]}"
        with patch("api.views._fetch_google_userinfo") as mock_userinfo:
            mock_userinfo.return_value = {
                "sub": sub,
                "email": email,
                "given_name": first_name,
                "family_name": "Student",
                "picture": "https://example.com/avatar.png",
            }
            resp = self.client.post(
                "/api/auth/google/",
                {"access_token": f"token-for-{sub}"},
                format="json",
            )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        return resp.data["token"]

    def test_health_check_get(self):
        response = self.client.get("/api/health/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], "ok")

    def test_password_auth_endpoints_are_disabled_in_google_only_mode(self):
        signup_resp = self.client.post(
            "/api/auth/sign-up/",
            {
                "first_name": "Ada",
                "university_email": "ada@gmail.com",
                "password": "Password123",
            },
            format="json",
        )
        self.assertEqual(signup_resp.status_code, status.HTTP_403_FORBIDDEN)

        signin_resp = self.client.post(
            "/api/auth/sign-in/",
            {"email": "ada@gmail.com", "password": "Password123"},
            format="json",
        )
        self.assertEqual(signin_resp.status_code, status.HTTP_403_FORBIDDEN)

        reset_resp = self.client.post(
            "/api/auth/request-password-reset/",
            {"email": "ada@gmail.com"},
            format="json",
        )
        self.assertEqual(reset_resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_dev_login_only_works_in_local_debug(self):
        url = "/api/auth/dev-login/"
        with override_settings(DEBUG=True, ALLOW_DEV_LOGIN=False):
            self.assertEqual(self.client.post(url).status_code, 404)
        with override_settings(DEBUG=False, ALLOW_DEV_LOGIN=True):
            self.assertEqual(self.client.post(url).status_code, 404)
        with override_settings(DEBUG=True, ALLOW_DEV_LOGIN=True):
            self.assertEqual(self.client.post(url, REMOTE_ADDR="10.0.0.5").status_code, 404)
            self.assertEqual(self.client.post(url).status_code, 200)
            token = self.client.post(url).json()["token"]
        res = self.client.get("/api/user/me/", HTTP_AUTHORIZATION=f"Bearer {token}")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["user"]["username"], "orbit_local_dev")

    def test_google_login_verify_me_profile_update_and_signout(self):
        token_a = self._google_login_and_get_token("ada@gmail.com", "Ada")
        token_b = self._google_login_and_get_token("grace@gmail.com", "Grace")

        # Empty student_id on profile update normalizes to None without unique collision
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_a}")
        upd_a = self.client.put("/api/user/profile/update/", {"student_id": ""}, format="json")
        self.assertEqual(upd_a.status_code, status.HTTP_200_OK)
        self.assertIsNone(upd_a.data["user"]["student_id"])

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_b}")
        upd_b = self.client.put("/api/user/profile/update/", {"student_id": "   "}, format="json")
        self.assertEqual(upd_b.status_code, status.HTTP_200_OK)
        self.assertIsNone(upd_b.data["user"]["student_id"])

        # Verify token
        self.client.credentials()
        verify_resp = self.client.post("/api/auth/verify-token/", {"token": token_a}, format="json")
        self.assertEqual(verify_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(verify_resp.data["valid"])

        # Authenticated /api/user/me/
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_a}")
        me_resp = self.client.get("/api/user/me/")
        self.assertEqual(me_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(me_resp.data["university_email"], "ada@gmail.com")

        # Sign out invalidates token
        signout_resp = self.client.post("/api/auth/sign-out/")
        self.assertEqual(signout_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(AuthToken.objects.get(token=token_a).is_active)

    def test_locations_nearby_confirm_suggestions_and_reviews(self):
        token_a = self._google_login_and_get_token("alan@gmail.com", "Alan")
        token_b = self._google_login_and_get_token("katherine@gmail.com", "Katherine")
        token_c = self._google_login_and_get_token("tunde@gmail.com", "Tunde")

        by_alias = self.client.get("/api/locations/?search=Main%20Lib")
        self.assertEqual(by_alias.status_code, status.HTTP_200_OK)
        self.assertEqual(len(by_alias.data), 1)

        nearby = self.client.get("/api/locations/nearby/?lat=6.5197&lng=3.3976&radius=40")
        self.assertEqual(nearby.status_code, status.HTTP_200_OK)
        self.assertEqual(len(nearby.data), 1)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_a}")
        create_loc = self.client.post(
            "/api/locations/",
            {
                "campus": self.campus.id,
                "name": "Science Annex",
                "aliases": ["SA"],
                "latitude": 6.5155,
                "longitude": 3.3979,
                "type": "lecture_hall",
                "is_verified": True,
            },
            format="json",
        )
        self.assertEqual(create_loc.status_code, status.HTTP_201_CREATED)
        self.assertFalse(create_loc.data["is_verified"])
        loc_id = create_loc.data["id"]

        for tok in (token_a, token_b, token_c):
            self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tok}")
            c_resp = self.client.post(f"/api/locations/{loc_id}/confirm/")
            self.assertEqual(c_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(Location.objects.get(pk=loc_id).is_verified)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_b}")
        sug_resp = self.client.post(
            f"/api/locations/{loc_id}/suggestions/",
            {"suggested_aliases": ["Fac Sci Annex"], "note": "Common local name"},
            format="json",
        )
        self.assertEqual(sug_resp.status_code, status.HTTP_201_CREATED)
        sug_id = sug_resp.data["id"]
        self.assertEqual(sug_resp.data["status"], "pending")

        for tok in (token_a, token_c):
            self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tok}")
            up_resp = self.client.post(f"/api/suggestions/{sug_id}/upvote/")
            self.assertEqual(up_resp.status_code, status.HTTP_200_OK)
        loc_updated = Location.objects.get(pk=loc_id)
        self.assertIn("Fac Sci Annex", loc_updated.aliases)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_a}")
        review_resp = self.client.post(
            "/api/reviews/",
            {"location": self.location.id, "rating": 5, "comment": "Quiet study space."},
            format="json",
        )
        self.assertEqual(review_resp.status_code, status.HTTP_201_CREATED)
        dup_resp = self.client.post(
            "/api/reviews/",
            {"location": self.location.id, "rating": 4, "comment": "Second attempt."},
            format="json",
        )
        self.assertEqual(dup_resp.status_code, status.HTTP_400_BAD_REQUEST)

        stats_resp = self.client.get("/api/user/stats/")
        self.assertEqual(stats_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(stats_resp.data["places_mapped"], 1)
        self.assertIn("Place Mapper", stats_resp.data["badges"])

    def test_private_zones_traces_and_shortcut_matching(self):
        token = self._google_login_and_get_token("walker@gmail.com", "Walker")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

        pz_resp = self.client.post(
            "/api/private-zones/",
            {"label": "My Hostel", "latitude": 6.5100, "longitude": 3.3850, "radius_meters": 60},
            format="json",
        )
        self.assertEqual(pz_resp.status_code, status.HTTP_201_CREATED)

        trace_resp = self.client.post(
            "/api/traces/",
            {
                "campus": self.campus.id,
                "duration_seconds": 210,
                "coordinates": [
                    [3.3935, 6.5170],
                    [3.3932, 6.5167],
                    [3.3924, 6.5161],
                    [3.3916, 6.5153],
                    [3.3905, 6.5150],
                    [3.3901, 6.5147],
                ],
            },
            format="json",
        )
        self.assertEqual(trace_resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(trace_resp.data["stored"])

    @patch("api.routing._fetch_osrm_segment", return_value=None)
    def test_orbit_hybrid_routing_uses_shortcuts_and_landmarks(self, _mock_osrm):
        resp = self.client.post(
            "/api/routes/",
            {
                "origin": {"lat": 6.5168, "lng": 3.3933},
                "destination": {"lat": 6.5149, "lng": 3.3904},
                "mode": "shortcut",
                "destination_name": "New Hall",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertGreater(resp.data["distance_meters"], 0)
        self.assertEqual(len(resp.data["used_shortcuts"]), 1)
        self.assertEqual(resp.data["used_shortcuts"][0]["name"], self.shortcut.name)

    def test_friends_event_rooms_and_live_location_sharing(self):
        token_host = self._google_login_and_get_token("host@gmail.com", "Host")
        token_friend = self._google_login_and_get_token("friend@gmail.com", "Friend")

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_host}")
        search_resp = self.client.get("/api/users/search/?q=friend")
        self.assertEqual(search_resp.status_code, status.HTTP_200_OK)
        friend_id = search_resp.data[0]["id"]

        req_resp = self.client.post("/api/friends/", {"addressee": friend_id}, format="json")
        self.assertEqual(req_resp.status_code, status.HTTP_201_CREATED)
        friendship_id = req_resp.data["id"]

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_friend}")
        acc_resp = self.client.post(f"/api/friends/{friendship_id}/respond/", {"action": "accept"}, format="json")
        self.assertEqual(acc_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(acc_resp.data["status"], "accepted")

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_host}")
        ends_at = (timezone.now() + timedelta(hours=4)).isoformat()
        ev_resp = self.client.post(
            "/api/events/",
            {
                "title": "UNILAG Freshers Concert",
                "venue_name": "Main Auditorium",
                "latitude": 6.5186,
                "longitude": 3.3978,
                "ends_at": ends_at,
            },
            format="json",
        )
        self.assertEqual(ev_resp.status_code, status.HTTP_201_CREATED)
        event_id = ev_resp.data["id"]
        invite_code = ev_resp.data["invite_code"]

        self.client.credentials()
        prev_resp = self.client.get(f"/api/events/preview/{invite_code}/")
        self.assertEqual(prev_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(prev_resp.data["title"], "UNILAG Freshers Concert")

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_friend}")
        join_resp = self.client.post("/api/events/join/", {"invite_code": invite_code}, format="json")
        self.assertEqual(join_resp.status_code, status.HTTP_200_OK)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_host}")
        share_resp = self.client.post(
            "/api/live-shares/",
            {"scope": "event", "event": event_id, "duration_minutes": 120, "micro_zone": "Near Main Stage"},
            format="json",
        )
        self.assertEqual(share_resp.status_code, status.HTTP_201_CREATED)

        ping_resp = self.client.post(
            "/api/live-shares/ping/",
            {"latitude": 6.51865, "longitude": 3.39782, "accuracy": 8.5, "micro_zone": "Front Left Stage"},
            format="json",
        )
        self.assertEqual(ping_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(ping_resp.data["updated"], 1)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_friend}")
        live_resp = self.client.get(f"/api/events/{event_id}/live/")
        self.assertEqual(live_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(live_resp.data), 1)
        self.assertEqual(live_resp.data[0]["micro_zone"], "Front Left Stage")

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_host}")
        stop_resp = self.client.post("/api/live-shares/stop/")
        self.assertEqual(stop_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(stop_resp.data["stopped"], 1)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_friend}")
        live_after = self.client.get(f"/api/events/{event_id}/live/")
        self.assertEqual(len(live_after.data), 0)

    def test_social_write_paths_cannot_be_abused(self):
        token_a = self._google_login_and_get_token("alice@gmail.com", "Alice")
        token_b = self._google_login_and_get_token("bob@gmail.com", "Bob")
        token_c = self._google_login_and_get_token("carol@gmail.com", "Carol")
        carol_id = User.objects.get(email="carol@gmail.com").id

        # Alice -> Bob accepted friendship
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_a}")
        bob_id = User.objects.get(email="bob@gmail.com").id
        fid = self.client.post("/api/friends/", {"addressee": bob_id}, format="json").data["id"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_b}")
        self.client.post(f"/api/friends/{fid}/respond/", {"action": "accept"}, format="json")

        # Requester cannot re-point an accepted friendship at someone else
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_a}")
        patch_resp = self.client.patch(f"/api/friends/{fid}/", {"addressee": carol_id}, format="json")
        self.assertEqual(patch_resp.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

        # Circles only accept accepted connections
        circle_resp = self.client.post("/api/circles/", {"name": "Crew", "members": [carol_id]}, format="json")
        self.assertEqual(circle_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Live share sessions cannot be edited directly
        share = self.client.post("/api/live-shares/", {"scope": "friends", "duration_minutes": 30}, format="json")
        self.assertEqual(share.status_code, status.HTTP_201_CREATED)
        edit = self.client.patch(
            f"/api/live-shares/{share.data['id']}/", {"expires_at": "2099-01-01T00:00:00Z"}, format="json"
        )
        self.assertEqual(edit.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

        # A participant cannot edit or delete the host's event
        ends_at = (timezone.now() + timedelta(hours=2)).isoformat()
        ev = self.client.post(
            "/api/events/",
            {"title": "Party", "venue_name": "Hall", "latitude": 6.5, "longitude": 3.39, "ends_at": ends_at},
            format="json",
        ).data
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_c}")
        self.client.post("/api/events/join/", {"invite_code": ev["invite_code"]}, format="json")
        self.assertEqual(
            self.client.patch(f"/api/events/{ev['id']}/", {"title": "Hijacked"}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(self.client.delete(f"/api/events/{ev['id']}/").status_code, status.HTTP_403_FORBIDDEN)

    def test_review_cannot_be_moved_to_another_location(self):
        token = self._google_login_and_get_token("reviewer@gmail.com", "Reviewer")
        other = Location.objects.create(
            campus=self.campus, name="Senate", latitude=6.517, longitude=3.39, type="landmark"
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        review = self.client.post(
            "/api/reviews/", {"location": self.location.id, "rating": 4, "comment": "Quiet"}, format="json"
        )
        self.assertEqual(review.status_code, status.HTTP_201_CREATED)

        moved = self.client.patch(f"/api/reviews/{review.data['id']}/", {"location": other.id}, format="json")
        self.assertEqual(moved.status_code, status.HTTP_400_BAD_REQUEST)

        edited = self.client.patch(f"/api/reviews/{review.data['id']}/", {"rating": 5}, format="json")
        self.assertEqual(edited.status_code, status.HTTP_200_OK)
        self.assertEqual(edited.data["location"], self.location.id)

    def test_saved_places_are_private_to_their_owner(self):
        place = {"name": "My lodge", "latitude": 6.5162, "longitude": 3.398}
        self.assertIn(self.client.post("/api/saved-places/", place, format="json").status_code, (401, 403))

        owner = self._google_login_and_get_token("owner@gmail.com", "Owner")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {owner}")
        saved = self.client.post("/api/saved-places/", place, format="json")
        self.assertEqual(saved.status_code, status.HTTP_201_CREATED)
        url = f"/api/saved-places/{saved.data['id']}/"
        self.assertEqual(self.client.patch(url, {"name": "Lodge"}, format="json").data["name"], "Lodge")

        other = self._google_login_and_get_token("other@gmail.com", "Other")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {other}")
        self.assertEqual(self.client.get("/api/saved-places/").data, [])
        self.assertEqual(self.client.delete(url).status_code, status.HTTP_404_NOT_FOUND)

    def test_seed_corrects_old_guesses_but_not_community_edits(self):
        call_command("seed_unilag", verbosity=0, stdout=StringIO())
        campus = Campus.objects.get(slug="unilag-akoka")
        jaja = Location.objects.get(campus=campus, name="Jaja Hall")
        Location.objects.filter(pk=jaja.pk).update(latitude=6.5184, longitude=3.3937, confirmation_count=2)
        Location.objects.filter(campus=campus, name="Moremi Hall").update(latitude=6.5, longitude=3.4)
        Location.objects.create(
            campus=campus, name="Yem Yem Supermarket", latitude=6.5153, longitude=3.3916, type="eatery"
        )

        call_command("seed_unilag", verbosity=0, stdout=StringIO())
        jaja.refresh_from_db()
        mariere = Location.objects.get(campus=campus, name="Mariere Hall")
        self.assertEqual(jaja.confirmation_count, 2)
        gap = haversine_meters(jaja.latitude, jaja.longitude, mariere.latitude, mariere.longitude)
        self.assertLess(gap, 250)
        self.assertEqual(Location.objects.get(campus=campus, name="Moremi Hall").latitude, 6.5)
        self.assertFalse(Location.objects.filter(campus=campus, name="Yem Yem Supermarket").exists())

    def test_route_says_when_it_is_only_a_straight_line(self):
        token = self._google_login_and_get_token("walker@gmail.com", "Walker")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        trip = {"origin": {"lat": 6.5175, "lng": 3.3968}, "destination": {"lat": 6.5162, "lng": 3.398}}

        with patch("api.routing._fetch_osrm_segment", return_value=None):
            guess = self.client.post("/api/routes/", trip, format="json")
        self.assertTrue(guess.data["is_estimate"])

        path = [[3.3968, 6.5175], [3.397, 6.5165], [3.398, 6.5162]]
        with patch("api.routing._fetch_osrm_segment", return_value=(path, [], 200.0, 150.0)):
            real = self.client.post("/api/routes/", trip, format="json")
        self.assertFalse(real.data["is_estimate"])

    def _connect(self, name):
        token = self._google_login_and_get_token(f"{name}@gmail.com", name.title())
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        return client, get_user_model().objects.get(email=f"{name}@gmail.com")

    def test_a_block_can_only_be_undone_by_the_person_who_made_it(self):
        ada, _ = self._connect("ada")
        ben, ben_user = self._connect("ben")
        request_id = ada.post("/api/friends/", {"addressee": ben_user.id}, format="json").data["id"]
        ben.post(f"/api/friends/{request_id}/respond/", {"action": "accept"}, format="json")
        url = f"/api/friends/{request_id}/"
        self.assertEqual(ada.post(f"{url}respond/", {"action": "block"}, format="json").status_code, 200)

        self.assertEqual(ben.post(f"{url}respond/", {"action": "accept"}, format="json").status_code, 404)
        self.assertEqual(ben.delete(url).status_code, 404)
        self.assertEqual(ben.get("/api/friends/").data, [])
        self.assertEqual(ada.delete(url).status_code, 204)

    def test_live_positions_reach_current_friends_only(self):
        host, _ = self._connect("ngozi")
        friend, friend_user = self._connect("tunde")
        guest, _ = self._connect("zara")
        request_id = host.post("/api/friends/", {"addressee": friend_user.id}, format="json").data["id"]
        friend.post(f"/api/friends/{request_id}/respond/", {"action": "accept"}, format="json")
        event = host.post(
            "/api/events/",
            {
                "title": "Matric night",
                "venue_name": "Amphi Theatre",
                "latitude": 6.51792,
                "longitude": 3.38988,
                "ends_at": (timezone.now() + timedelta(hours=3)).isoformat(),
            },
            format="json",
        ).data
        for person in (friend, guest):
            person.post("/api/events/join/", {"invite_code": event["invite_code"]}, format="json")
        circle = host.post("/api/circles/", {"name": "Close", "members": [friend_user.id]}, format="json").data
        position = {"latitude": 6.518, "longitude": 3.39}

        for share in (
            {"scope": "friends"},
            {"scope": "event", "event": event["id"]},
            {"scope": "circle", "circle": circle["id"]},
        ):
            host.post("/api/live-shares/", share, format="json")
        with patch("api.views._broadcast_live_event") as sent:
            host.post("/api/live-shares/ping/", position, format="json")
        self.assertEqual({call.args[0] for call in sent.call_args_list}, {f"user_{friend_user.id}"})
        self.assertEqual(sent.call_count, 3)
        self.assertEqual(len(friend.get("/api/live-shares/friends/").data), 3)
        self.assertEqual(len(friend.get(f"/api/events/{event['id']}/live/").data), 1)
        self.assertEqual(guest.get("/api/live-shares/friends/").data, [])
        self.assertEqual(guest.get(f"/api/events/{event['id']}/live/").data, [])

        host.delete(f"/api/friends/{request_id}/")
        with patch("api.views._broadcast_live_event") as sent:
            host.post("/api/live-shares/ping/", position, format="json")
        sent.assert_not_called()
        self.assertEqual(friend.get("/api/live-shares/friends/").data, [])
