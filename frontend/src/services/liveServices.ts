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
