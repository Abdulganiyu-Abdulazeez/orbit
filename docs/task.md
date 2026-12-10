# Orbit — Master Task List & Progress Tracker

Track progress toward the full **Orbit** release below. Items marked `[x]` are completed and verified in the codebase; remaining `[ ]` items require external credentials, native mobile tooling, or an on-campus field test.

---

## Phase 0: Baseline Completed (Initial Codebase)
- [x] Custom Django `api.User` model (`AbstractUser` + `google_id`) and `auth_api.UserProfile`
- [x] Unified Bearer `AuthToken` authentication (`sign-up`, `sign-in`, `sign-out`, `verify-token`, Google OAuth)
- [x] Core `Campus`, `Location` (with `aliases` JSONField), and `Review` models & REST endpoints
- [x] Location search by name/alias (`?search=`) and category filter (`?type=`) with computed rating/review counts
- [x] React 19 + TypeScript + Vite + Tailwind v3 frontend shell with `ProtectedRoute`, `Login`, `Signup`, `Sidebar`, and `PlaceDetails`
- [x] Backend test suite covering auth, locations, reviews, Google OAuth, and `501` stubs

---

## Phase 1: Rebrand, Repo Cleanup & Open-Source Map Migration (OSM + MapLibre)
- [x] Rebrand all user-facing copy, page titles, metadata, and logos from **CampusNav** to **Orbit**
- [x] Clean up legacy/abandoned repo clutter per [agent.md](../agent.md)
- [x] Upgrade [docker-compose.yml](../docker-compose.yml) to **PostgreSQL + PostGIS** (`postgis/postgis:16-3.4-alpine`) + **Redis** service
- [x] Remove `@react-google-maps/api` and `@types/google.maps` from `frontend/package.json`
- [x] Install **MapLibre GL JS** (`maplibre-gl`) and rebuild [Map.tsx](../frontend/src/components/Map.tsx) using OpenStreetMap vector tiles
- [x] Add live user GPS indicator (blue dot + accuracy circle + "Locate Me" button)
- [x] Build the **User Profile & Settings** page ([Profile.tsx](../frontend/src/pages/Profile.tsx))

---

## Phase 2: Hyper-Local Data Model & UNILAG Community Directory
- [x] Upgrade `Campus` → localized `Zone` (slug, description, boundary polygon, active status, `/api/zones/` & `/api/campuses/`)
- [x] Expand `Location` model with `official_name`, `description`, 12 local types, `visit_count`, `confirmation_count`, `last_confirmed_at`, and `status`
- [x] Create UNILAG seed/import management command ([seed_unilag.py](../backend/api/management/commands/seed_unilag.py)) seeding UNILAG Akoka zone, 25 landmarks/aliases, 5 shortcuts (unverified until checked on the ground; `--mark-verified` after a field check), plus `--fetch-osm` Overpass API importer
- [x] Build frontend **"Add Missing Place / Drop Pin"** flow ([AddPlaceModal.tsx](../frontend/src/components/AddPlaceModal.tsx))
- [x] Add proximity duplicate check (`GET /api/locations/nearby/` within 30m with 1-click "Add as Alias" fallback)
- [x] Add **"Suggest Name / Alias Update"** and **"Confirm Still Accurate"** community voting endpoints with auto-verification & auto-apply at 3 votes
- [x] Add contributor profile stats & badges (`GET /api/user/stats/`)

---

## Phase 3: Passive Auto-Mapping & Community Shortcut Discovery
- [x] Build opt-in **"Auto-Map Mode"** toggle in [Sidebar.tsx](../frontend/src/components/Sidebar.tsx)
- [x] Implement client-side GPS tracker with accuracy filtering (>35m rejected) in [useAutoMapper.ts](../frontend/src/hooks/useAutoMapper.ts)
- [x] Implement **Dwell / Stop Detector** (detects staying within 25m for 3 minutes at an unmapped spot)
- [x] Build non-intrusive **"Name This Spot"** prompt card ([DwellPromptCard.tsx](../frontend/src/components/DwellPromptCard.tsx))
- [x] Implement **Private Zones** (`PrivateZone` API + manager in [Profile.tsx](../frontend/src/pages/Profile.tsx) + server-side trace clipping)
- [x] Create backend `GpsTrace` and `CommunityShortcut` models & `/api/traces/`, `/api/shortcuts/` endpoints
- [x] Build trace-to-shortcut matching & auto-promotion pipeline (≥3 unique walkers)
- [x] Render verified **Community Shortcuts** as a toggleable dashed overlay layer on MapLibre

---

## Phase 4: Native Landmark-Aware Routing & Active Navigation
- [x] Integrate open-source OSRM pedestrian foot routing (`OSRM_FOOT_URL`) with offline pedestrian fallback in [routing.py](../backend/api/routing.py)
- [x] Build hybrid **Orbit Routing Service** replacing the `501` stub at `POST /api/routes/`
- [x] Implement **Landmark-Anchored Direction Formatter** enriching steps with nearby verified Orbit landmarks
- [x] Build **Active Navigation Mode** ([NavigationPanel.tsx](../frontend/src/components/NavigationPanel.tsx))
- [x] Add route preference toggle: **"Fastest Shortcut"** vs. **"Main Paved Roads"** + **"Night-Safe Mode (Well-lit paths only)"**

---

## Phase 5: Connections (Friends), Event Rooms & Live Venue Locator
- [x] Design & migrate social models: `Friendship`, `FriendCircle`, `EventRoom`, and `LiveShareSession`
- [x] Build Connections REST API & UI ([SocialPanel.tsx](../frontend/src/components/SocialPanel.tsx))
- [x] Add **Django Channels + Daphne** ASGI WebSocket layer ([asgi.py](../backend/backend/asgi.py), [consumers.py](../backend/api/consumers.py))
- [x] Build real-time location broadcast consumer (`ws/live/`) + `POST /api/live-shares/ping/`
- [x] Build **Event / Party Venue Room** creation, join-by-code, Route to Venue, and public guest preview ([EventPreview.tsx](../frontend/src/pages/EventPreview.tsx))
- [x] Build **Live Venue Map & Friend Avatars** in [Map.tsx](../frontend/src/components/Map.tsx)
- [x] Build **"Find Friend" Venue Compass Mode** ([VenueCompassModal.tsx](../frontend/src/components/VenueCompassModal.tsx))
- [x] Add global **"Sharing Live Location"** banner + one-tap **Stop (Ghost Mode)** kill switch

---

## Phase 6: Offline Resilience, Mobile Packaging & Launch Readiness
- [x] Configure Orbit as an installable **PWA** ([manifest.webmanifest](../frontend/public/manifest.webmanifest) + offline service worker [sw.js](../frontend/public/sw.js))
- [x] Add DRF rate limiting and Django Admin moderation actions
- [ ] Run full automated verification (`python manage.py check`, `python manage.py test api`, `npm run build`, `npm run lint`) — the earlier "8/8 passing" note was wrong: `api/tests.py` has 6 tests, and lint wasn't checking any `.ts`/`.tsx` files until the ESLint config was fixed
- [x] Enforce **Google-only authentication** (no email/password signup, no custom domain or SMTP email verification needed)
- [ ] Package frontend with **Capacitor** (Android / iOS) for native locked-screen background geolocation (requires Android Studio / Xcode SDK)
- [ ] Conduct live on-campus field test at UNILAG with friends

---

## 💡 Suggestions & Strategic Ideas

1. **Start Hyper-Focused on UNILAG Before Expanding:** Make UNILAG 100% magical first (every faculty annex, hostel back-gate, buka/eatery, photocopy spot, and shortcut), then clone the Zone 0 playbook to YABATECH, LASU, OAU, UI, and Lagos estates.
2. **Test the WhatsApp Viral Loop at Your Next Campus Event:** Create an Event Room inside Orbit and drop the `/event/<INVITE_CODE>` link in your group chat so friends without accounts see the venue preview card and join in one tap.
3. **Run `--fetch-osm` to Expand Beyond the 25 Seeded Landmarks:** `python manage.py seed_unilag --fetch-osm` imports extra OpenStreetMap buildings & eateries in UNILAG Akoka automatically.
4. **Bundle an Offline UNILAG `.pmtiles` File Before Campus Launch:** Export a ~10 MB Protomaps `.pmtiles` slice for UNILAG and point `VITE_MAP_STYLE_URL` at it for instant offline tile loading on congested 3G.
5. **Switch to PostGIS + Redis in Production:** Set `DB_ENGINE=postgis` and `USE_REDIS_CHANNELS=True` in `backend/.env` when deploying via Docker or Supabase Postgres + Upstash Redis for multi-worker WebSockets.
6. **Gamify the First 30 Days ("Orbit Pioneers"):** Your profile already computes `contributor_score` and awards `Place Mapper`, `Shortcut Scout`, `Local Verifier`, and `Orbit Pioneer` badges — add a community leaderboard once your first UNILAG testers join.
