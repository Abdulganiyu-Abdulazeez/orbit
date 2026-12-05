# Orbit — Product Requirements Document (PRD)

> **Version:** 1.0  
> **Pilot Community:** University of Lagos (UNILAG)  
> **Architecture Direction:** OpenStreetMap + Open-Source Geospatial & Real-Time Stack  
> **Confirmed Decisions:** Django 6 + DRF + PostGIS + Django Channels/Redis; MapLibre GL JS + OpenStreetMap vector tiles; Mobile-first Web PWA first, then Capacitor native wrapper for background GPS.

---

## 1. Executive Summary & Problem Statement

Mainstream mapping apps like Google Maps fail last-mile navigation roughly **4 out of 10 times** in hyper-local African environments such as Nigerian university campuses (e.g., **UNILAG**), residential estates, and large event complexes:

- **Missing Places & Micro-Venues:** Newly built halls, student eateries, canopies/event grounds, shortcuts, faculty annexes, and informal hangout spots do not exist on the map.
- **Outdated or Non-Native Names:** Official or legacy labels differ completely from what locals actually call a place (e.g., *New Hall*, *Love Garden*, *Lagoon Front*, *CITS*, *Moremi*, *Mariere*, *Yem Yem*, *First Gate*). Users feel lost reading unfamiliar names.
- **Non-Native Directions:** Turn-by-turn routing defaults to vehicle roads and unnamed road segments instead of the actual pedestrian footpaths, cut-throughs, and landmarks natives use daily.
- **The "Where Are You?" Venue Problem:** Even after reaching a venue or party, locating friends in a crowd requires repeated phone calls, vague descriptions ("I'm near the speaker by the left tent"), and wasted time.

**Orbit** bridges this gap by combining **OpenStreetMap & open-source mapping SDKs**, **community-powered passive mapping**, **native landmark-aware routing**, and **real-time friend/event location sharing** into a single hyper-local navigation platform.

---

## 2. Target Users & Pilot Strategy

### Primary Personas
1. **The Newcomer / Fresher / Visitor:** Needs reliable, native-language directions to lecture halls, hostels, offices, and event venues without getting misdirected.
2. **The Daily Local / Explorer:** Knows campus shortcuts and popular spots; effortlessly enriches the map through opt-in passive route/stop mapping and quick naming prompts.
3. **The Social Connector / Event Attendee:** Going to a party, concert, fellowship, or hangout; wants friends to navigate straight to the venue and immediately see everyone's exact position on the live venue map.

### Rollout Strategy
- **Phase 1 Pilot:** **UNILAG (Akoka Campus)** — tightly bounded (~2 km radius), high foot-traffic density, high smartphone penetration, frequent student events, and notorious last-mile naming gaps.
- **Phase 2 Expansion:** Neighboring campuses & hubs (YABATECH, UNILAG Idi-Araba/CMUL, LASU, Yaba tech corridor, major Lagos event centers).

---

## 3. Core Product Pillars & Functional Requirements

### Pillar 1: Localized Open-Source Map & Community Directory
- **FR-1.1 OpenStreetMap Base Map:** **MapLibre GL JS** rendered over OpenStreetMap vector tiles (OpenFreeMap / Protomaps PMTiles) with custom OSM Street and Dark themes tuned for high-zoom pedestrian detail.
- **FR-1.2 Multi-Zone Architecture:** Generalize `Campus` into localized **Zones / Communities** (starting with UNILAG) defined by geospatial bounding polygons so users automatically load their active community layer.
- **FR-1.3 Native Naming & Aliases:** Every place supports:
  - Primary **Local Name** (what natives actually call it) + optional **Official Name**
  - Multiple searchable **Aliases / Slang Tags**
  - Expanded categories: `lecture_hall`, `hostel`, `library`, `facility`, `venue`, `eatery`, `landmark`, `gate`, `transport_stop`, `hangout`, `other`
  - Rich metadata: description, photos, crowd/open status, visit popularity score, freshness timestamp, and verification badge.
- **FR-1.4 Manual Pin & Community Edits:** Any authenticated user can drop a pin on the map to add a missing place, suggest an alias, rename an outdated spot, or flag closed/moved locations.

### Pillar 2: Passive Auto-Mapping & Community Shortcut Discovery
- **FR-2.1 Opt-In Location Telemetry ("Auto-Map Mode"):** When a user enables Location & Auto-Map, Orbit records battery-conscious, accuracy-filtered GPS traces during active movement.
- **FR-2.2 Unmapped Stop / Dwell Detection:**
  - When a user dwells within a ~20–30m radius for a configurable threshold (e.g., 3–5 minutes) at a spot with no matching Orbit location (or an unverified/stale location), Orbit queues a lightweight prompt: *"You visited an unmapped spot near Faculty of Science — name it for the community?"*
  - Prompts are non-intrusive (in-app banner/drawer or post-trip card; never blocks active navigation). Users can name it, tag a category, mark as "Private / Ignore" (never ask again), or dismiss.
- **FR-2.3 Popular Route & Shortcut Extraction:**
  - Anonymized walking traces are snapped/clustered to identify high-frequency paths not present on standard road maps (cut-throughs, footpaths between hostels and faculties, alleyways).
  - Traces that cross a community threshold (e.g., walked by ≥ 3 distinct users) are promoted as candidate **Community Shortcuts**, where locals can name/verify them (e.g., *"Moremi → New Hall Footpath"*).
- **FR-2.4 Community Consensus & Anti-Spam:**
  - Upvote/confirm ("Name accurate?" / "Path still open?") workflow.
  - Proximity deduplication (warn when adding a place within 25m of an existing POI; suggest adding an alias instead).
  - Auto-verification threshold (e.g., confirmed by N trusted contributors or moderator review) and contributor reputation/badges.
- **FR-2.5 Privacy-First Trace Handling:**
  - Automatically trim the first/last 50–100m of any contributed trace (or user-defined "Private Zones" like hostels/homes) before aggregating community routes.
  - Never expose raw individual user traces to other users.

### Pillar 3: Native-Aware Pedestrian Routing & Active Navigation
- **FR-3.1 Open-Source Pedestrian Routing + Shortcut Graph:**
  - Replace the `501` stub at `POST /api/routes/` with a real routing pipeline combining **OSRM / Valhalla** (OSM pedestrian profile) with Orbit's verified **Community Shortcut Graph** so routes actively prefer popular local walkways and cut-throughs.
- **FR-3.2 Native Landmark-Anchored Directions:**
  - Enrich turn-by-turn steps with nearby verified Orbit landmarks instead of unnamed street segments (e.g., *"Walk past Love Garden on your right, then take the footpath toward CITS — 3 min"*).
- **FR-3.3 Active Navigation UI:**
  - Live user location dot + heading cone, route polyline on map, live distance & walking ETA, step-by-step drawer, off-route recalculation, and arrival confirmation.

### Pillar 4: Connections, Events & Live Venue Friend Locator
- **FR-4.1 Connections (Friends) Graph:**
  - Add connections via username/email search, shareable invite link, or QR code.
  - Full request lifecycle: send, accept, decline, remove, block.
  - Optional friend circles/groups (e.g., *Roommates*, *Squad*, *Dept Group*).
- **FR-4.2 Live Location Sharing Sessions:**
  - Users can start a live location share with selected friends, a group, or an Event Room.
  - Mandatory duration controls (`30m`, `1h`, `4h`, `Until Event Ends`), one-tap **Stop / Ghost Mode**, and visible "Sharing Live" banner whenever broadcasting.
- **FR-4.3 Event / Party Venue Rooms:**
  - Create an **Event** tied to an Orbit Location (or custom venue pin) with title, start/end time, and invite list / invite link.
  - **Before Arrival:** Invited friends tap the event card to get Orbit's localized route straight to the venue (and see which friends are en route vs. already arrived).
  - **At the Venue:** Switch to **Live Venue Radar** — high-zoom map showing exact real-time friend avatars inside the venue, accuracy rings, relative distance & compass direction (*"Tunde — 18m ahead-right"*), and optional quick micro-zone status tags (*"Near Main Stage"*, *"By the Gate"*, *"Food Stand"*).

---

## 4. Technical Architecture

```mermaid
flowchart TD
    subgraph Client["Orbit Client (React 19 + Vite PWA / Capacitor Mobile)"]
        MapUI["MapLibre GL JS (OSM Vector Tiles + Orbit Overlays)"]
        Geo["GPS Tracker & Dwell Detector"]
        Nav["Active Navigation & Venue Radar"]
        WSClient["WebSocket Live Location Client"]
    end

    subgraph Backend["Orbit Backend (Django 6 + DRF + Django Channels)"]
        REST["REST API (Auth, Places, Shortcuts, Friends, Events)"]
        WSS["WebSocket Consumers (Live Friend & Event Rooms)"]
        AutoMap["Dwell & Shortcut Aggregation Service"]
        Router["Hybrid Route Service (OSRM/Valhalla + Orbit Shortcuts + Landmarks)"]
    end

    subgraph Data["Data & Geospatial Infrastructure"]
        PostGIS["PostgreSQL + PostGIS (Zones, Places, Shortcuts, Social Graph)"]
        Redis["Redis (Channels Pub/Sub + Ephemeral Live Coordinates with TTL)"]
        OSMEngine["OSRM / Valhalla Pedestrian Engine (UNILAG / Lagos OSM Extract)"]
        Tiles["OpenFreeMap / Protomaps PMTiles (OSM Vector Tiles)"]
    end

    MapUI --> Tiles
    MapUI --> REST
    Geo --> REST
    Nav --> REST
    WSClient <--> WSS

    REST --> PostGIS
    REST --> Router
    REST --> AutoMap
    AutoMap --> PostGIS
    Router --> OSMEngine
    Router --> PostGIS
    WSS <--> Redis
    WSS --> PostGIS
```

---

## 5. Privacy, Safety & Platform Realities

- **Explicit Opt-In:** Both Passive Auto-Mapping and Live Friend Sharing are OFF by default.
- **Ephemeral Live Coordinates:** Live broadcasts live in Redis with short TTLs (2–5 minutes) and are never permanently logged.
- **One-Tap Ghost Mode & Time-Boxed Shares:** Every live share auto-expires and has an instant kill switch.
- **Private Zone Fuzzing:** Users can mark personal zones (hostel/home) where auto-mapping pauses and traces are clipped before aggregation.
- **Web PWA vs. Native Background GPS:** Browsers pause GPS when locked; Phase 1–5 run cleanly as a mobile-first Web PWA for foreground use, and Phase 6 packages the exact React codebase via **Capacitor** for true background GPS tracking on Android/iOS.

---

## 6. Phased Release Roadmap & Success Metrics

| Release | Scope | Key Success Metric |
|---|---|---|
| **M1 — Open Map & UNILAG Foundation** | Rebrand to Orbit, migrate to MapLibre + OSM + PostGIS, seed UNILAG landmarks/aliases, ship Add/Suggest Place & Profile UI | 100+ verified UNILAG places & local aliases searchable in <300ms |
| **M2 — Native Routing & Auto-Map Beta** | Live GPS tracking, dwell/stop detection with "Name this spot" prompt, community shortcuts graph, landmark-aware walking routes | >80% of UNILAG point-to-point routes use real walkways/shortcuts & local landmark cues |
| **M3 — Connections & Live Venue Sharing** | Friend requests/groups, Django Channels WebSockets, Event Rooms, live venue map + compass finder | <2s live friend position latency; successful multi-friend test at a live campus event |
| **M4 — Offline PWA & Native Mobile Packaging** | Offline UNILAG tile/POI caching, Capacitor Android/iOS build with true background geolocation & push prompts | App remains usable on spotty 3G/offline campus zones; reliable background dwell detection |
