import type { Map as MapLibreMap, PointLike } from 'maplibre-gl';
import type { Location } from '../services/api';
import type { MapSearchResult } from '../services/liveServices';
import { haversineMeters } from './geo';

/** Room around a tap, so a name does not have to be hit exactly. */
const TAP_REACH_PX = 6;
/** The map marks a building's middle and Orbit may mark its door, so allow for its size. */
const SAME_PLACE_M = 60;
const COMMON_WORDS = new Set([
  'hall',
  'faculty',
  'department',
  'university',
  'lagos',
  'unilag',
  'main',
  'the',
  'and',
  'for',
]);

/** The layers of the current map look that draw place names. */
const nameLayers = (map: MapLibreMap) =>
  map.isStyleLoaded() || map.getStyle()
    ? map
        .getStyle()
        .layers.filter((layer) => 'source-layer' in layer && layer['source-layer'] === 'poi')
        .map((layer) => layer.id)
    : [];

export function showMapNames(map: MapLibreMap, visible: boolean) {
  nameLayers(map).forEach((id) =>
    map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none'),
  );
}

/** Names appear a little earlier than the map look asks for, so halls are readable on arrival. */
export function showMapNamesEarlier(map: MapLibreMap) {
  nameLayers(map).forEach((id) => {
    const from = map.getLayer(id)?.minzoom ?? 0;
    if (from > 15) map.setLayerZoomRange(id, from - 1, 24);
  });
}

/** A named point in the map's data as a place, at the map's own position for it. */
export function toMapPlace(
  properties: Record<string, unknown>,
  [lng, lat]: number[],
): MapSearchResult {
  const kind = String(properties.subclass ?? properties.class ?? '').replaceAll('_', ' ');
  return {
    id: `poi-${lng.toFixed(5)},${lat.toFixed(5)}`,
    name: String(properties.name),
    detail: kind.charAt(0).toUpperCase() + kind.slice(1),
    lat,
    lng,
  };
}

/** The place whose name or symbol is drawn at this point, at the map's own position for it. */
export function mapPlaceAt(
  map: MapLibreMap,
  { x, y }: { x: number; y: number },
): MapSearchResult | null {
  const layers = nameLayers(map);
  if (layers.length === 0) return null;
  const box: [PointLike, PointLike] = [
    [x - TAP_REACH_PX, y - TAP_REACH_PX],
    [x + TAP_REACH_PX, y + TAP_REACH_PX],
  ];
  const feature = map.queryRenderedFeatures(box, { layers }).find((f) => f.properties.name);
  if (!feature || feature.geometry.type !== 'Point') return null;
  return toMapPlace(feature.properties, feature.geometry.coordinates);
}

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !COMMON_WORDS.has(w));

/** Orbit's own record of a place on the map, if it has one: close by and sharing part of the name. */
export function matchOrbitPlace(result: MapSearchResult, places: Location[]): Location | null {
  const wanted = new Set(words(result.name));
  let best: Location | null = null;
  let bestDistance = SAME_PLACE_M;
  places.forEach((place) => {
    const distance = haversineMeters(result.lat, result.lng, place.latitude, place.longitude);
    if (distance >= bestDistance) return;
    if (!words([place.name, ...place.aliases].join(' ')).some((w) => wanted.has(w))) return;
    best = place;
    bestDistance = distance;
  });
  return best;
}
