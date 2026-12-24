/**
 * Live third-party data used by the dashboard. Every value shown in the UI comes from one of
 * these APIs or from the Orbit backend; when a source is unavailable the UI says so.
 *
 *  - TomTom Traffic + Routing (needs VITE_TOMTOM_API_KEY): live speeds, hold-ups, drive times
 *  - Photon (OpenStreetMap search, no key): places outside Orbit's own data
 *  - Open-Meteo (no key): current weather
 *  - routing.openstreetmap.de (no key): driving directions when there is no TomTom key
 */
import type { OrbitRouteResponse } from './api';

const TOMTOM_STORAGE = 'orbitTomTomKey';

function storedTomTomKey(): string {
  if (!import.meta.env.DEV) return '';
  try {
    return localStorage.getItem(TOMTOM_STORAGE) ?? '';
  } catch {
    return '';
  }
}

const TOMTOM_KEY = (import.meta.env.VITE_TOMTOM_API_KEY || '').trim() || storedTomTomKey();
export const TRAFFIC_ENABLED = Boolean(TOMTOM_KEY);

export const TRAFFIC_FLOW_TILES = `https://api.tomtom.com/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png?key=${TOMTOM_KEY}&tileSize=512`;
export const TRAFFIC_INCIDENT_TILES = `https://api.tomtom.com/traffic/map/4/tile/incidents/s3/{z}/{x}/{y}.png?key=${TOMTOM_KEY}&tileSize=512`;

export interface LatLng {
  lat: number;
  lng: number;
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/**
 * Development only: checks a pasted key with TomTom, then keeps it in this browser.
 * A published site needs VITE_TOMTOM_API_KEY instead.
 */
export async function connectTomTom(input: string): Promise<void> {
  const key = input.trim();
  if (!/^[A-Za-z0-9]+$/.test(key)) {
    throw new Error('That is not the full key. Click the key in TomTom to copy it, then paste.');
  }
  let res: Response;
  try {
    res = await fetch(
      `https://api.tomtom.com/traffic/services/4/flowSegmentData/relative0/14/json?key=${key}&point=6.5170,3.3870`,
    );
  } catch {
    throw new Error('Could not reach TomTom. Check your internet connection.');
  }
  if (res.status === 401 || res.status === 403) {
    throw new Error('TomTom did not accept this key. Copy it again from your TomTom page.');
  }
  localStorage.setItem(TOMTOM_STORAGE, key);
  window.location.reload();
}

// --- Traffic -----------------------------------------------------------------

export interface TrafficReading {
  currentSpeed: number;
  freeFlowSpeed: number;
  /** Current speed as a share of the free-flow speed, 0 to 1. */
  flow: number;
  delaySeconds: number;
  roadClosed: boolean;
  readAt: number;
}

/** Live speed on the measured road nearest to a point. Null when no road there is measured. */
export async function getTrafficNear(
  point: LatLng,
  signal?: AbortSignal,
): Promise<TrafficReading | null> {
  const url = `https://api.tomtom.com/traffic/services/4/flowSegmentData/relative0/14/json?key=${TOMTOM_KEY}&unit=KMPH&point=${point.lat.toFixed(5)},${point.lng.toFixed(5)}`;
  const res = await fetch(url, { signal });
  if (res.status === 400 || res.status === 404) return null;
  if (res.status === 401 || res.status === 403) throw new Error('TomTom rejected the API key.');
  if (res.status === 429) throw new Error("Today's free traffic requests are used up.");
  if (!res.ok) throw new Error('Traffic service is not responding.');
  const { flowSegmentData: d } = (await res.json()) as {
    flowSegmentData: {
      currentSpeed: number;
      freeFlowSpeed: number;
      currentTravelTime: number;
      freeFlowTravelTime: number;
      roadClosure?: boolean;
    };
  };
  return {
    currentSpeed: d.currentSpeed,
    freeFlowSpeed: d.freeFlowSpeed,
    flow: d.freeFlowSpeed > 0 ? Math.min(1, d.currentSpeed / d.freeFlowSpeed) : 0,
    delaySeconds: Math.max(0, d.currentTravelTime - d.freeFlowTravelTime),
    roadClosed: Boolean(d.roadClosure),
    readAt: Date.now(),
  };
}

// --- Directions ------------------------------------------------------

function baseRoute(
  engine: string,
  distance: number,
  duration: number,
  coordinates: [number, number][],
  steps: OrbitRouteResponse['steps'],
): OrbitRouteResponse {
  return {
    engine,
    mode: 'drive',
    is_estimate: false,
    distance_meters: distance,
    duration_seconds: duration,
    geometry: { type: 'LineString', coordinates },
    steps,
    used_shortcuts: [],
  };
}

async function tomtomDrive(from: LatLng, to: LatLng): Promise<OrbitRouteResponse> {
  const data = await getJson<{
    routes: Array<{
      summary: {
        lengthInMeters: number;
        travelTimeInSeconds: number;
        trafficDelayInSeconds: number;
      };
      legs: Array<{ points: Array<{ latitude: number; longitude: number }> }>;
      guidance?: {
        instructions: Array<{
          message?: string;
          routeOffsetInMeters: number;
          travelTimeInSeconds: number;
          point: { latitude: number; longitude: number };
        }>;
      };
    }>;
  }>(
    `https://api.tomtom.com/routing/1/calculateRoute/${from.lat},${from.lng}:${to.lat},${to.lng}/json?key=${TOMTOM_KEY}&traffic=true&travelMode=car&instructionsType=text`,
  );
  const route = data.routes[0];
  if (!route) throw new Error('No driving route found.');
  const turns = route.guidance?.instructions ?? [];
  const steps = turns.map((turn, i) => {
    const next = turns[i + 1];
    return {
      instruction: turn.message || 'Continue',
      distance_meters: next ? next.routeOffsetInMeters - turn.routeOffsetInMeters : 0,
      duration_seconds: next ? next.travelTimeInSeconds - turn.travelTimeInSeconds : 0,
      is_shortcut: false,
      landmark: null,
      coordinate: [turn.point.longitude, turn.point.latitude] as [number, number],
    };
  });
  return {
    ...baseRoute(
      'tomtom',
      route.summary.lengthInMeters,
      route.summary.travelTimeInSeconds,
      route.legs.flatMap((leg) =>
        leg.points.map((p) => [p.longitude, p.latitude] as [number, number]),
      ),
      steps,
    ),
    traffic_delay_seconds: route.summary.trafficDelayInSeconds,
  };
}

/** Routes over OpenStreetMap's own paths, for a car or on foot. */
async function osrmRoute(
  profile: 'car' | 'foot',
  from: LatLng,
  to: LatLng,
): Promise<OrbitRouteResponse> {
  const data = await getJson<{
    routes: Array<{
      distance: number;
      duration: number;
      geometry: { coordinates: [number, number][] };
      legs: Array<{
        steps: Array<{
          name: string;
          distance: number;
          duration: number;
          maneuver: { type: string; modifier?: string; location: [number, number] };
        }>;
      }>;
    }>;
  }>(
    `https://routing.openstreetmap.de/routed-${profile}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true`,
  );
  const route = data.routes[0];
  if (!route) throw new Error('No route found.');
  const steps = route.legs.flatMap((leg) =>
    leg.steps.map((s) => {
      const road = s.name ? ` onto ${s.name}` : '';
      const { type, modifier } = s.maneuver;
      let instruction = `Continue${road}`;
      if (type === 'depart') instruction = `Start${s.name ? ` on ${s.name}` : ''}`;
      else if (type === 'arrive') instruction = 'Arrive at your destination';
      else if (type.includes('roundabout') || type === 'rotary')
        instruction = `Take the roundabout${road}`;
      else if (modifier === 'uturn') instruction = `Make a U-turn${road}`;
      else if (modifier && modifier !== 'straight') instruction = `Turn ${modifier}${road}`;
      return {
        instruction,
        distance_meters: s.distance,
        duration_seconds: s.duration,
        is_shortcut: false,
        landmark: null,
        coordinate: s.maneuver.location,
      };
    }),
  );
  return {
    ...baseRoute(
      `osrm-${profile}`,
      route.distance,
      route.duration,
      route.geometry.coordinates,
      steps,
    ),
    mode: profile === 'car' ? 'drive' : 'paved',
  };
}

export function computeDriveRoute(from: LatLng, to: LatLng): Promise<OrbitRouteResponse> {
  return TRAFFIC_ENABLED ? tomtomDrive(from, to) : osrmRoute('car', from, to);
}

/** Walking without the Orbit server: real paths, but no community shortcuts. */
export const computeWalkRoute = (from: LatLng, to: LatLng) => osrmRoute('foot', from, to);

// --- Place search beyond Orbit's own data ------------------------------------

export interface MapSearchResult extends LatLng {
  id: string;
  name: string;
  detail: string;
}

export async function searchMap(
  query: string,
  near: LatLng,
  signal?: AbortSignal,
): Promise<MapSearchResult[]> {
  const data = await getJson<{
    features: Array<{
      geometry: { coordinates: [number, number] };
      properties: Record<string, string | number | undefined>;
    }>;
  }>(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=${near.lat}&lon=${near.lng}&limit=6&lang=en`,
    signal,
  );
  return data.features
    .filter((f) => f.properties.name || f.properties.street)
    .map((f) => {
      const p = f.properties;
      const name = String(p.name || p.street);
      const detail = [p.street, p.district, p.city, p.state, p.country]
        .filter((part): part is string => Boolean(part) && part !== name)
        .slice(0, 3)
        .join(', ');
      return {
        id: `${p.osm_type}-${p.osm_id}`,
        name,
        detail,
        lng: f.geometry.coordinates[0],
        lat: f.geometry.coordinates[1],
      };
    });
}

// --- Weather -----------------------------------------------------------------

export interface Weather {
  temperature: number;
  high: number;
  low: number;
  windKmh: number;
  visibilityKm: number | null;
  description: string;
}

function describeWeather(code: number): string {
  if (code === 0) return 'Clear';
  if (code <= 2) return 'Partly cloudy';
  if (code === 3) return 'Cloudy';
  if (code <= 48) return 'Foggy';
  if (code <= 57) return 'Drizzle';
  if (code <= 67 || (code >= 80 && code <= 82)) return 'Rain';
  if (code >= 95) return 'Thunderstorm';
  return 'Mixed';
}

export async function getWeather(at: LatLng): Promise<Weather> {
  const d = await getJson<{
    current: {
      temperature_2m: number;
      weather_code: number;
      wind_speed_10m: number;
      visibility?: number | null;
    };
    daily: { temperature_2m_max: number[]; temperature_2m_min: number[] };
  }>(
    `https://api.open-meteo.com/v1/forecast?latitude=${at.lat}&longitude=${at.lng}&current=temperature_2m,weather_code,wind_speed_10m,visibility&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto`,
  );
  return {
    temperature: d.current.temperature_2m,
    high: d.daily.temperature_2m_max[0],
    low: d.daily.temperature_2m_min[0],
    windKmh: d.current.wind_speed_10m,
    visibilityKm: d.current.visibility != null ? d.current.visibility / 1000 : null,
    description: describeWeather(d.current.weather_code),
  };
}
