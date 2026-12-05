import math
from typing import Iterable, Sequence

EARTH_RADIUS_M = 6371000.0


def haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance between two WGS84 points in meters."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * EARTH_RADIUS_M * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def bearing_degrees(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Initial compass bearing from point 1 to point 2 in degrees [0, 360)."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dlambda = math.radians(lng2 - lng1)
    y = math.sin(dlambda) * math.cos(phi2)
    x = math.cos(phi1) * math.sin(phi2) - math.sin(phi1) * math.cos(phi2) * math.cos(dlambda)
    return (math.degrees(math.atan2(y, x)) + 360.0) % 360.0


def cardinal_direction(bearing: float) -> str:
    dirs = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"]
    return dirs[int(((bearing + 22.5) % 360.0) // 45.0)]


def polyline_length_meters(coords: Sequence[Sequence[float]]) -> float:
    """Total length in meters for a sequence of [lng, lat] pairs."""
    if len(coords) < 2:
        return 0.0
    total = 0.0
    for i in range(len(coords) - 1):
        lng1, lat1 = coords[i][0], coords[i][1]
        lng2, lat2 = coords[i + 1][0], coords[i + 1][1]
        total += haversine_meters(lat1, lng1, lat2, lng2)
    return total


def point_to_segment_distance_meters(
    lat: float, lng: float, lat1: float, lng1: float, lat2: float, lng2: float
) -> float:
    """Approximate shortest distance in meters from (lat, lng) to segment (lat1, lng1)-(lat2, lng2)."""
    cos_lat = math.cos(math.radians(lat))
    px = lng * 111320.0 * cos_lat
    py = lat * 111320.0
    x1 = lng1 * 111320.0 * cos_lat
    y1 = lat1 * 111320.0
    x2 = lng2 * 111320.0 * cos_lat
    y2 = lat2 * 111320.0

    dx = x2 - x1
    dy = y2 - y1
    seg_len_sq = dx * dx + dy * dy
    if seg_len_sq == 0.0:
        return math.hypot(px - x1, py - y1)

    t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / seg_len_sq))
    proj_x = x1 + t * dx
    proj_y = y1 + t * dy
    return math.hypot(px - proj_x, py - proj_y)


def min_distance_to_polyline_meters(lat: float, lng: float, coords: Sequence[Sequence[float]]) -> float:
    """Minimum distance in meters from a point to a [lng, lat] polyline."""
    if not coords:
        return float("inf")
    if len(coords) == 1:
        return haversine_meters(lat, lng, coords[0][1], coords[0][0])
    best = float("inf")
    for i in range(len(coords) - 1):
        d = point_to_segment_distance_meters(
            lat, lng, coords[i][1], coords[i][0], coords[i + 1][1], coords[i + 1][0]
        )
        if d < best:
            best = d
    return best


def clip_trace_for_privacy(
    coords: Sequence[Sequence[float]],
    private_zones: Iterable[tuple[float, float, float]] = (),
    trim_meters: float = 40.0,
) -> list[list[float]]:
    """
    Strip points inside user PrivateZones and trim start/end buffer meters
    before storing or aggregating community GPS traces.
    """
    zones = list(private_zones)
    filtered: list[list[float]] = []
    for pt in coords:
        if len(pt) < 2:
            continue
        lng, lat = float(pt[0]), float(pt[1])
        inside_private = any(
            haversine_meters(lat, lng, z_lat, z_lng) <= z_rad for (z_lat, z_lng, z_rad) in zones
        )
        if not inside_private:
            filtered.append([lng, lat])

    if len(filtered) < 3 or trim_meters <= 0:
        return filtered

    # Trim start
    dist = 0.0
    start_idx = 0
    for i in range(len(filtered) - 1):
        dist += haversine_meters(filtered[i][1], filtered[i][0], filtered[i + 1][1], filtered[i + 1][0])
        if dist >= trim_meters:
            start_idx = i + 1
            break

    # Trim end
    dist = 0.0
    end_idx = len(filtered)
    for i in range(len(filtered) - 1, 0, -1):
        dist += haversine_meters(filtered[i][1], filtered[i][0], filtered[i - 1][1], filtered[i - 1][0])
        if dist >= trim_meters:
            end_idx = i
            break

    if end_idx - start_idx < 2:
        return filtered
    return filtered[start_idx:end_idx]


def polylines_overlap(
    coords_a: Sequence[Sequence[float]],
    coords_b: Sequence[Sequence[float]],
    max_avg_distance_m: float = 35.0,
) -> bool:
    """Check if two [lng, lat] polylines represent essentially the same walking shortcut."""
    if len(coords_a) < 2 or len(coords_b) < 2:
        return False

    a_start, a_end = coords_a[0], coords_a[-1]
    b_start, b_end = coords_b[0], coords_b[-1]

    direct_endpoints = (
        haversine_meters(a_start[1], a_start[0], b_start[1], b_start[0]) <= max_avg_distance_m * 1.5
        and haversine_meters(a_end[1], a_end[0], b_end[1], b_end[0]) <= max_avg_distance_m * 1.5
    )
    reverse_endpoints = (
        haversine_meters(a_start[1], a_start[0], b_end[1], b_end[0]) <= max_avg_distance_m * 1.5
        and haversine_meters(a_end[1], a_end[0], b_start[1], b_start[0]) <= max_avg_distance_m * 1.5
    )
    if not (direct_endpoints or reverse_endpoints):
        return False

    sample = coords_a if len(coords_a) <= 12 else coords_a[:: max(1, len(coords_a) // 10)]
    avg_dist = sum(min_distance_to_polyline_meters(pt[1], pt[0], coords_b) for pt in sample) / len(sample)
    return avg_dist <= max_avg_distance_m
