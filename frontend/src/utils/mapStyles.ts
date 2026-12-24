import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';

export type MapTheme = 'satellite' | 'dark' | 'streets';

const FONT = ['Noto Sans Regular'];
const CUSTOM_STYLE_URL = (import.meta.env.VITE_MAP_STYLE_URL || '').trim();

const MAJOR = ['motorway', 'trunk', 'primary'];
const MIDDLE = ['secondary', 'tertiary'];
const LOCAL = ['minor', 'service', 'busway'];
const WALK = ['path', 'track', 'pedestrian'];

const classIn = (classes: string[]) =>
  ['match', ['get', 'class'], classes, true, false] as unknown as true;

const width = (z12: number, z16: number, z19: number) =>
  ['interpolate', ['exponential', 1.5], ['zoom'], 12, z12, 16, z16, 19, z19] as unknown as number;

function roadLayers(color: { major: string; middle: string; local: string; walk: string }) {
  const line = (
    id: string,
    classes: string[],
    lineColor: string,
    lineWidth: number,
    minzoom: number,
    dash?: number[]
  ): LayerSpecification => ({
    id,
    type: 'line',
    source: 'osm',
    'source-layer': 'transportation',
    minzoom,
    filter: classIn(classes),
    layout: { 'line-cap': dash ? 'butt' : 'round', 'line-join': 'round' },
    paint: {
      'line-color': lineColor,
      'line-width': lineWidth,
      ...(dash ? { 'line-dasharray': dash } : {}),
    },
  });
  return [
    line('road-walk', WALK, color.walk, width(0.4, 1.6, 4), 14, [2, 1.4]),
    line('road-local', LOCAL, color.local, width(0.5, 2.6, 11), 12.5),
    line('road-middle', MIDDLE, color.middle, width(1, 4.5, 16), 10),
    line('road-major', MAJOR, color.major, width(1.6, 6, 20), 6),
  ];
}

function labelLayers(): LayerSpecification[] {
  const halo = { 'text-halo-color': 'rgba(8,12,11,0.85)', 'text-halo-width': 1.4 };
  return [
    {
      id: 'label-road',
      type: 'symbol',
      source: 'osm',
      'source-layer': 'transportation_name',
      minzoom: 14,
      layout: {
        'symbol-placement': 'line',
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': FONT,
        'text-size': 11.5,
      },
      paint: { 'text-color': 'rgba(255,255,255,0.8)', ...halo },
    },
    {
      id: 'label-water',
      type: 'symbol',
      source: 'osm',
      'source-layer': 'water_name',
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': FONT,
        'text-size': 12,
      },
      paint: { 'text-color': '#a9cfe0', ...halo },
    },
    {
      id: 'label-area',
      type: 'symbol',
      source: 'osm',
      'source-layer': 'place',
      maxzoom: 16,
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': FONT,
        'text-size': ['interpolate', ['linear'], ['zoom'], 8, 11, 15, 15],
        'text-max-width': 8,
      },
      paint: { 'text-color': '#ffffff', ...halo },
    },
    {
      id: 'label-place',
      type: 'symbol',
      source: 'osm',
      'source-layer': 'poi',
      minzoom: 15,
      filter: ['has', 'name'],
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': FONT,
        'text-size': 12,
        'text-max-width': 9,
        'symbol-sort-key': ['get', 'rank'],
      },
      paint: { 'text-color': '#e8f2c4', ...halo },
    },
  ];
}

function osmStyle(
  sources: StyleSpecification['sources'],
  layers: LayerSpecification[]
): StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      ...sources,
    },
    layers,
  };
}

const satelliteStyle = osmStyle(
  {
    imagery: {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    },
  },
  [
    { id: 'background', type: 'background', paint: { 'background-color': '#0d1211' } },
    {
      id: 'imagery',
      type: 'raster',
      source: 'imagery',
      paint: {
        'raster-brightness-max': 0.72,
        'raster-saturation': -0.18,
        'raster-contrast': 0.08,
      },
    },
    ...roadLayers({
      major: 'rgba(255,255,255,0.5)',
      middle: 'rgba(255,255,255,0.38)',
      local: 'rgba(255,255,255,0.24)',
      walk: 'rgba(214,242,107,0.55)',
    }),
    ...labelLayers(),
  ]
);

const darkStyle = osmStyle({}, [
  { id: 'background', type: 'background', paint: { 'background-color': '#101514' } },
  {
    id: 'green',
    type: 'fill',
    source: 'osm',
    'source-layer': 'landcover',
    paint: { 'fill-color': '#16211b', 'fill-opacity': 0.9 },
  },
  {
    id: 'campus-land',
    type: 'fill',
    source: 'osm',
    'source-layer': 'landuse',
    filter: classIn(['university', 'college', 'school']),
    paint: { 'fill-color': '#1a2420' },
  },
  {
    id: 'water',
    type: 'fill',
    source: 'osm',
    'source-layer': 'water',
    paint: { 'fill-color': '#0b2029' },
  },
  ...roadLayers({
    major: '#59645f',
    middle: '#434d49',
    local: '#303836',
    walk: 'rgba(214,242,107,0.45)',
  }),
  {
    id: 'buildings',
    type: 'fill-extrusion',
    source: 'osm',
    'source-layer': 'building',
    minzoom: 14,
    paint: {
      'fill-extrusion-color': '#27302d',
      'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
      'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
      'fill-extrusion-opacity': 0.85,
    },
  },
  ...labelLayers(),
]);

export function getMapStyle(theme: MapTheme): StyleSpecification | string {
  if (theme === 'satellite') return satelliteStyle;
  if (theme === 'dark') return darkStyle;
  return CUSTOM_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty';
}
