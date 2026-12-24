import heapq
import math
from typing import Any

import requests
from decouple import config

from .geo import bearing_degrees, cardinal_direction, haversine_meters, polyline_length_meters
from .models import CommunityShortcut, Location

# router.project-osrm.org only serves the car profile, whatever profile is in the URL,
# so it returned driving routes. The FOSSGIS server runs a real foot profile (fair-use
# policy applies; self-host OSRM with foot.lua before launch).
OSRM_FOOT_URL = config(
    "OSRM_FOOT_URL",
    default="https://routing.openstreetmap.de/routed-foot/route/v1/foot",
)

WALKING_SPEED_MPS = 1.35  # ~4.86 km/h average brisk campus walking speed


def _nearest_landmark(lat: float, lng: float, locations: list[Location], max_dist_m: float = 75.0):
    best = None
    best_dist = max_dist_m
    for loc in locations:
        d = haversine_meters(lat, lng, loc.latitude, loc.longitude)
        if d < best_dist:
            best_dist = d
            best = loc
    return best, best_dist


def _relative_side(prev_bearing: float, landmark_bearing: float) -> str:
    diff = (landmark_bearing - prev_bearing + 360.0) % 360.0
    if 25.0 <= diff <= 155.0:
        return "on your right"
    if 205.0 <= diff <= 335.0:
        return "on your left"
    if diff < 25.0 or diff > 335.0:
        return "straight ahead"
    return "nearby"


def _fetch_osrm_segment(
    start_lat: float, start_lng: float, end_lat: float, end_lng: float
) -> tuple[list[list[float]], list[dict[str, Any]], float, float] | None:
    """Query open-source OSRM pedestrian router for a single walking leg."""
    url = f"{OSRM_FOOT_URL.rstrip('/')}/{start_lng},{start_lat};{end_lng},{end_lat}"
    try:
        resp = requests.get(
            url,
            params={"overview": "full", "geometries": "geojson", "steps": "true"},
            timeout=6,
            headers={"User-Agent": "OrbitRouter/1.0"},
        )
        if resp.status_code != 200:
            return None
        payload = resp.json()
        routes = payload.get("routes") or []
        if not routes:
            return None
        route = routes[0]
        coords = route.get("geometry", {}).get("coordinates") or []
        raw_steps = []
        for leg in route.get("legs", []):
            raw_steps.extend(leg.get("steps", []))
        return coords, raw_steps, float(route.get("distance", 0.0)), float(route.get("duration", 0.0))
    except Exception:
        return None


def _find_shortcut_path(
    origin: tuple[float, float],
    dest: tuple[float, float],
    shortcuts: list[CommunityShortcut],
) -> tuple[list[CommunityShortcut], list[bool]] | None:
    """
    Use Dijkstra over shortcut endpoints to find if chaining 1+ Orbit community shortcuts
    beats walking around on standard roads.
    Returns (ordered_shortcuts, reversed_flags) or None.
    """
    direct_dist = haversine_meters(origin[0], origin[1], dest[0], dest[1])
    if direct_dist < 40.0 or not shortcuts:
        return None

    # Build nodes: 0 = origin, 1 = dest, 2 + 2*i = shortcut start, 2 + 2*i + 1 = shortcut end
    nodes: list[tuple[float, float]] = [origin, dest]
    valid_shortcuts: list[CommunityShortcut] = []
    for sc in shortcuts:
        if len(sc.coordinates) >= 2:
            valid_shortcuts.append(sc)
            start_pt = sc.coordinates[0]
            end_pt = sc.coordinates[-1]
            nodes.append((float(start_pt[1]), float(start_pt[0])))
            nodes.append((float(end_pt[1]), float(end_pt[0])))

    if not valid_shortcuts:
        return None

    # Adjacency list: node_idx -> list of (neighbor, cost, shortcut_idx_or_None, is_reversed)
    adj: dict[int, list[tuple[int, float, int | None, bool]]] = {i: [] for i in range(len(nodes))}

    # Baseline direct walking edge (penalized slightly by 1.25 road-detour factor)
    adj[0].append((1, direct_dist * 1.25, None, False))

    # Shortcut edges get a 0.85 native-shortcut preference factor
    for idx, sc in enumerate(valid_shortcuts):
        u = 2 + 2 * idx
        v = u + 1
        sc_len = sc.distance_meters or polyline_length_meters(sc.coordinates)
        cost = sc_len * 0.85
        adj[u].append((v, cost, idx, False))
        adj[v].append((u, cost, idx, True))

    # Connect origin -> shortcut endpoints, shortcut endpoints -> dest, and nearby shortcut endpoints
    for i in range(2, len(nodes)):
        d_from_origin = haversine_meters(origin[0], origin[1], nodes[i][0], nodes[i][1])
        if d_from_origin <= max(500.0, direct_dist * 0.9):
            adj[0].append((i, d_from_origin * 1.15, None, False))

        d_to_dest = haversine_meters(nodes[i][0], nodes[i][1], dest[0], dest[1])
        if d_to_dest <= max(500.0, direct_dist * 0.9):
            adj[i].append((1, d_to_dest * 1.15, None, False))

        for j in range(i + 1, len(nodes)):
            # Skip same shortcut pair
            if (i - 2) // 2 == (j - 2) // 2:
                continue
            d_between = haversine_meters(nodes[i][0], nodes[i][1], nodes[j][0], nodes[j][1])
            if d_between <= 350.0:
                adj[i].append((j, d_between * 1.15, None, False))
                adj[j].append((i, d_between * 1.15, None, False))

    # Dijkstra
    pq: list[tuple[float, int]] = [(0.0, 0)]
    dist_map: dict[int, float] = {0: 0.0}
    parent: dict[int, tuple[int, int | None, bool]] = {}

    while pq:
        curr_cost, u = heapq.heappop(pq)
        if curr_cost > dist_map.get(u, float("inf")):
            continue
        if u == 1:
            break
        for v, edge_cost, sc_idx, is_rev in adj[u]:
            nxt = curr_cost + edge_cost
            if nxt < dist_map.get(v, float("inf")):
                dist_map[v] = nxt
                parent[v] = (u, sc_idx, is_rev)
                heapq.heappush(pq, (nxt, v))

    if 1 not in parent:
        return None

    chosen: list[tuple[CommunityShortcut, bool]] = []
    cur = 1
    while cur != 0:
        prev, sc_idx, is_rev = parent[cur]
        if sc_idx is not None:
            chosen.append((valid_shortcuts[sc_idx], is_rev))
        cur = prev

    if not chosen:
        return None
    chosen.reverse()
    return [c[0] for c in chosen], [c[1] for c in chosen]


def compute_orbit_route(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    mode: str = "shortcut",
    avoid_dark: bool = False,
    destination_name: str = "",
) -> dict[str, Any]:
    """
    Compute a localized Orbit pedestrian route combining OSRM walking paths,
    verified CommunityShortcuts, and native landmark-anchored directions.
    """
    locations = list(Location.objects.filter(status="active").order_by("-is_verified", "-visit_count"))
    dest_landmark, _ = _nearest_landmark(dest_lat, dest_lng, locations, max_dist_m=60.0)
    final_dest_label = destination_name or (dest_landmark.name if dest_landmark else "your destination")

    shortcut_qs = CommunityShortcut.objects.filter(is_verified=True)
    if avoid_dark or mode == "paved":
        shortcut_qs = shortcut_qs.filter(is_well_lit=True, daytime_only=False)

    used_shortcuts: list[dict[str, Any]] = []
    full_coords: list[list[float]] = []
    steps: list[dict[str, Any]] = []
    engine_source = "orbit_hybrid"
    # True once any part is a straight line because the path router gave no answer
    is_estimate = False

    shortcut_plan = (
        _find_shortcut_path((origin_lat, origin_lng), (dest_lat, dest_lng), list(shortcut_qs))
        if mode == "shortcut"
        else None
    )

    if shortcut_plan:
        chosen_shortcuts, rev_flags = shortcut_plan
        curr_lat, curr_lng = origin_lat, origin_lng

        for sc, is_rev in zip(chosen_shortcuts, rev_flags):
            sc_coords = list(reversed(sc.coordinates)) if is_rev else list(sc.coordinates)
            entry_lng, entry_lat = float(sc_coords[0][0]), float(sc_coords[0][1])

            # Connector leg from current point to shortcut entry
            leg_dist = haversine_meters(curr_lat, curr_lng, entry_lat, entry_lng)
            if leg_dist > 15.0:
                osrm_leg = _fetch_osrm_segment(curr_lat, curr_lng, entry_lat, entry_lng)
                if osrm_leg:
                    leg_coords, _, d_m, dur_s = osrm_leg
                else:
                    is_estimate = True
                    leg_coords = [[curr_lng, curr_lat], [entry_lng, entry_lat]]
                    d_m = leg_dist
                    dur_s = leg_dist / WALKING_SPEED_MPS

                full_coords.extend(leg_coords if not full_coords else leg_coords[1:])
                b = bearing_degrees(curr_lat, curr_lng, entry_lat, entry_lng)
                mid_lat, mid_lng = (curr_lat + entry_lat) / 2.0, (curr_lng + entry_lng) / 2.0
                lm, _ = _nearest_landmark(mid_lat, mid_lng, locations)
                cue = (
                    f"Head {cardinal_direction(b)} past {lm.name} ({_relative_side(b, bearing_degrees(curr_lat, curr_lng, lm.latitude, lm.longitude))}) toward {sc.name}"
                    if lm
                    else f"Head {cardinal_direction(b)} to enter {sc.name}"
                )
                steps.append(
                    {
                        "instruction": cue,
                        "distance_meters": round(d_m, 1),
                        "duration_seconds": int(round(dur_s)),
                        "is_shortcut": False,
                        "landmark": lm.name if lm else None,
                        "coordinate": [entry_lng, entry_lat],
                    }
                )

            # Traverse the Orbit community shortcut itself
            sc_dist = sc.distance_meters or polyline_length_meters(sc_coords)
            sc_dur = sc.estimated_walk_seconds or int(round(sc_dist / WALKING_SPEED_MPS))
            full_coords.extend(sc_coords if not full_coords else sc_coords[1:])

            sc_mid = sc_coords[len(sc_coords) // 2]
            sc_lm, _ = _nearest_landmark(float(sc_mid[1]), float(sc_mid[0]), locations)
            sc_instruction = (
                f"Take Orbit shortcut: {sc.name} (passing near {sc_lm.name})"
                if sc_lm
                else f"Take Orbit shortcut: {sc.name}"
            )
            steps.append(
                {
                    "instruction": sc_instruction,
                    "distance_meters": round(sc_dist, 1),
                    "duration_seconds": int(sc_dur),
                    "is_shortcut": True,
                    "shortcut_id": sc.id,
                    "landmark": sc_lm.name if sc_lm else None,
                    "coordinate": sc_coords[-1],
                }
            )
            used_shortcuts.append(
                {
                    "id": sc.id,
                    "name": sc.name,
                    "distance_meters": round(sc_dist, 1),
                    "is_well_lit": sc.is_well_lit,
                    "daytime_only": sc.daytime_only,
                }
            )
            curr_lng, curr_lat = float(sc_coords[-1][0]), float(sc_coords[-1][1])

        # Final leg from last shortcut exit to destination
        tail_dist = haversine_meters(curr_lat, curr_lng, dest_lat, dest_lng)
        if tail_dist > 12.0:
            osrm_tail = _fetch_osrm_segment(curr_lat, curr_lng, dest_lat, dest_lng)
            if osrm_tail:
                tail_coords, _, d_m, dur_s = osrm_tail
            else:
                is_estimate = True
                tail_coords = [[curr_lng, curr_lat], [dest_lng, dest_lat]]
                d_m = tail_dist
                dur_s = tail_dist / WALKING_SPEED_MPS

            full_coords.extend(tail_coords if not full_coords else tail_coords[1:])
            b = bearing_degrees(curr_lat, curr_lng, dest_lat, dest_lng)
            steps.append(
                {
                    "instruction": f"Continue {cardinal_direction(b)} to arrive at {final_dest_label}",
                    "distance_meters": round(d_m, 1),
                    "duration_seconds": int(round(dur_s)),
                    "is_shortcut": False,
                    "landmark": final_dest_label,
                    "coordinate": [dest_lng, dest_lat],
                }
            )
    else:
        # Pure OSRM foot routing enriched with Orbit local landmarks
        osrm_full = _fetch_osrm_segment(origin_lat, origin_lng, dest_lat, dest_lng)
        if osrm_full:
            engine_source = "osrm_foot_landmarks"
            full_coords, raw_steps, _, _ = osrm_full
            for idx, st in enumerate(raw_steps):
                maneuver = st.get("maneuver", {})
                loc_pt = maneuver.get("location") or [dest_lng, dest_lat]
                m_type = maneuver.get("type", "continue")
                modifier = (maneuver.get("modifier") or "").replace("_", " ").strip()
                road_name = (st.get("name") or "").strip()
                st_dist = float(st.get("distance", 0.0))
                st_dur = float(st.get("duration", 0.0))

                if m_type == "arrive":
                    instruction = f"Arrive at {final_dest_label}"
                    lm_name = final_dest_label
                else:
                    lm, _ = _nearest_landmark(float(loc_pt[1]), float(loc_pt[0]), locations)
                    lm_name = lm.name if lm else None
                    if m_type == "depart":
                        action = f"Walk {modifier or 'ahead'}"
                    elif m_type == "turn" and modifier:
                        action = f"Turn {modifier}"
                    else:
                        action = f"Continue {modifier}".strip()

                    if lm and (not road_name or road_name.lower() in {"unnamed road", "path", "footway"}):
                        instruction = f"{action} near {lm.name}"
                    elif lm and road_name:
                        instruction = f"{action} onto {road_name} (by {lm.name})"
                    elif road_name:
                        instruction = f"{action} along {road_name}"
                    else:
                        instruction = f"{action} toward {final_dest_label}"

                if st_dist > 3.0 or m_type == "arrive" or idx == 0:
                    steps.append(
                        {
                            "instruction": instruction,
                            "distance_meters": round(st_dist, 1),
                            "duration_seconds": int(round(st_dur)),
                            "is_shortcut": False,
                            "landmark": lm_name,
                            "coordinate": loc_pt,
                        }
                    )
        else:
            # Offline / OSRM unreachable fallback: direct pedestrian vector with nearby landmarks
            engine_source = "orbit_pedestrian_fallback"
            is_estimate = True
            full_coords = [[origin_lng, origin_lat], [dest_lng, dest_lat]]
            d_m = haversine_meters(origin_lat, origin_lng, dest_lat, dest_lng)
            b = bearing_degrees(origin_lat, origin_lng, dest_lat, dest_lng)
            mid_lat, mid_lng = (origin_lat + dest_lat) / 2.0, (origin_lng + dest_lng) / 2.0
            lm, _ = _nearest_landmark(mid_lat, mid_lng, locations, max_dist_m=150.0)
            steps = [
                {
                    "instruction": (
                        f"Walk {cardinal_direction(b)} past {lm.name} toward {final_dest_label}"
                        if lm
                        else f"Walk {cardinal_direction(b)} toward {final_dest_label}"
                    ),
                    "distance_meters": round(d_m, 1),
                    "duration_seconds": int(round(d_m / WALKING_SPEED_MPS)),
                    "is_shortcut": False,
                    "landmark": lm.name if lm else None,
                    "coordinate": [dest_lng, dest_lat],
                },
                {
                    "instruction": f"Arrive at {final_dest_label}",
                    "distance_meters": 0.0,
                    "duration_seconds": 0,
                    "is_shortcut": False,
                    "landmark": final_dest_label,
                    "coordinate": [dest_lng, dest_lat],
                },
            ]

    total_distance = round(polyline_length_meters(full_coords), 1)
    total_duration = max(15, int(round(total_distance / WALKING_SPEED_MPS)))
    if steps and steps[-1]["distance_meters"] > 0:
        steps.append(
            {
                "instruction": f"Arrive at {final_dest_label}",
                "distance_meters": 0.0,
                "duration_seconds": 0,
                "is_shortcut": False,
                "landmark": final_dest_label,
                "coordinate": [dest_lng, dest_lat],
            }
        )

    return {
        "engine": engine_source,
        "is_estimate": is_estimate,
        "mode": mode,
        "avoid_dark": avoid_dark,
        "distance_meters": total_distance,
        "duration_seconds": total_duration,
        "geometry": {
            "type": "LineString",
            "coordinates": full_coords,
        },
        "steps": steps,
        "used_shortcuts": used_shortcuts,
    }
