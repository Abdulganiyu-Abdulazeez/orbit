import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { haversineMeters } from '../utils/geo';
import { toMapPlace } from '../utils/mapPlaces';
import type { MapSearchResult } from './liveServices';

/** The same map data the campus map is drawn from. */
const MAP_DATA_URL = 'https://tiles.openfreemap.org/planet';
/** Place names are only in the most detailed tiles. */
const ZOOM = 14;
const CAMPUS = { west: 3.3835, east: 3.4025, south: 6.509, north: 6.5235 };
/** The map often holds one building twice, as a point and as an outline. */
const SAME_BUILDING_M = 80;

const tileX = (lng: number) => Math.floor(((lng + 180) / 360) * 2 ** ZOOM);
const tileY = (lat: number) =>
  Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** ZOOM);

async function namesInTile(template: string, x: number, y: number): Promise<MapSearchResult[]> {
  const url = template
    .replace('{z}', String(ZOOM))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Map data answered ${res.status}`);
  const layer = new VectorTile(new PbfReader(await res.arrayBuffer())).layers.poi;
  const names: MapSearchResult[] = [];
  for (let i = 0; i < (layer?.length ?? 0); i += 1) {
    const { geometry, properties } = layer.feature(i).toGeoJSON(x, y, ZOOM);
    if (geometry.type === 'Point' && properties?.name) {
      names.push(toMapPlace(properties, geometry.coordinates));
    }
  }
  return names;
}

async function load(): Promise<MapSearchResult[]> {
  const res = await fetch(MAP_DATA_URL);
  if (!res.ok) throw new Error(`Map data answered ${res.status}`);
  const template = ((await res.json()) as { tiles: string[] }).tiles[0];

  const tiles: Promise<MapSearchResult[]>[] = [];
  for (let x = tileX(CAMPUS.west); x <= tileX(CAMPUS.east); x += 1) {
    for (let y = tileY(CAMPUS.north); y <= tileY(CAMPUS.south); y += 1) {
      tiles.push(namesInTile(template, x, y));
    }
  }

  const places: MapSearchResult[] = [];
  (await Promise.all(tiles)).flat().forEach((place) => {
    const { lat, lng, name } = place;
    if (lat < CAMPUS.south || lat > CAMPUS.north || lng < CAMPUS.west || lng > CAMPUS.east) return;
    const repeated = places.some(
      (p) =>
        p.name.toLowerCase() === name.toLowerCase() &&
        haversineMeters(p.lat, p.lng, lat, lng) < SAME_BUILDING_M,
    );
    if (!repeated) places.push(place);
  });
  return places;
}

let names: Promise<MapSearchResult[]> | null = null;

/** Every named place on campus, read once from the map's own data. */
export function getCampusNames(): Promise<MapSearchResult[]> {
  names ??= load().catch((err: unknown) => {
    names = null; // Try again next time instead of remembering the failure
    throw err;
  });
  return names;
}

/** Places whose name has every word typed, those starting with the first word on top. */
export function findCampusNames(places: MapSearchResult[], text: string): MapSearchResult[] {
  const typed = text.toLowerCase().split(/\s+/).filter(Boolean);
  // Everything here is on campus, so "Jaja Hall unilag" should still find Jaja Hall
  const wanted = typed.filter((word) => word !== 'unilag');
  const parts = wanted.length > 0 ? wanted : typed;
  const starts = (place: MapSearchResult) => place.name.toLowerCase().startsWith(parts[0]);
  return places
    .filter((place) => parts.every((word) => place.name.toLowerCase().includes(word)))
    .sort((a, b) => Number(starts(b)) - Number(starts(a)) || a.name.localeCompare(b.name));
}
