import type { OrbitRouteResponse } from '../services/api';

type Point = { lat: number; lng: number };

/** Nearest spot on a line: how far away it is, and how far along the line it lies. */
function project(coords: [number, number][], { lat, lng }: Point) {
  const perLat = 111320;
  const perLng = perLat * Math.cos((lat * Math.PI) / 180);
  let along = 0;
  let best = { offM: Infinity, alongM: 0 };
  for (let i = 1; i < coords.length; i += 1) {
    const ax = (coords[i - 1][0] - lng) * perLng;
    const ay = (coords[i - 1][1] - lat) * perLat;
    const dx = (coords[i][0] - lng) * perLng - ax;
    const dy = (coords[i][1] - lat) * perLat - ay;
    const length = Math.hypot(dx, dy);
    const t = length === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length ** 2));
    const offM = Math.hypot(ax + dx * t, ay + dy * t);
    if (offM < best.offM) best = { offM, alongM: along + length * t };
    along += length;
  }
  return { ...best, totalM: along };
}

export interface RouteProgress {
  /** Distance from the drawn line. */
  offM: number;
  remainingM: number;
  remainingSeconds: number;
  /** The step to do next, and how far ahead it is. */
  nextStep: number;
  nextStepM: number;
}

/** Closer than this, a turn is being made rather than coming up. */
const AT_TURN_M = 8;

export function routeProgress(route: OrbitRouteResponse, at: Point): RouteProgress | null {
  const coords = route.geometry.coordinates;
  if (coords.length < 2 || route.steps.length === 0) return null;
  const { offM, alongM, totalM } = project(coords, at);
  const remainingM = Math.max(0, totalM - alongM);
  const stepAlong = route.steps.map(
    ({ coordinate: [lng, lat] }) => project(coords, { lat, lng }).alongM,
  );
  const upcoming = stepAlong.findIndex((m) => m > alongM + AT_TURN_M);
  const nextStep = upcoming === -1 ? route.steps.length - 1 : upcoming;
  return {
    offM,
    remainingM,
    remainingSeconds: totalM > 0 ? (route.duration_seconds * remainingM) / totalM : 0,
    nextStep,
    nextStepM: Math.max(0, stepAlong[nextStep] - alongM),
  };
}
