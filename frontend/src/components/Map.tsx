import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Feature, FeatureCollection } from 'geojson';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { LiveUserCoords } from '../hooks/useAutoMapper';
import { APPROXIMATE_ACCURACY_M, type LocationStatus } from '../hooks/useLiveLocation';
import { GUEST_MODE } from '../services/api';
import type {
  Campus,
  CommunityShortcut,
  EventRoom,
  LiveShareSession,
  Location,
  NewSavedPlace,
  OrbitRouteResponse,
  SavedPlace,
} from '../services/api';
import {
  TRAFFIC_ENABLED,
  TRAFFIC_FLOW_TILES,
  TRAFFIC_INCIDENT_TILES,
  type LatLng,
  type MapSearchResult,
} from '../services/liveServices';
import { getMapStyle, type MapTheme } from '../utils/mapStyles';
import { prefersReducedMotion, sliceLine } from '../utils/motion';
import { enableTrackpadPan } from '../utils/trackpad';
import { PLACE_TYPES } from '../utils/placeTypes';
import { Icon, type IconName } from './Icon';
import { formatDuration } from '../utils/geo';
import { mapPlaceAt, showMapNames, showMapNamesEarlier } from '../utils/mapPlaces';
import { MapPlaceCard } from './MapPlaceCard';
import { PillTabs } from './PillTabs';
import { savedAt } from '../hooks/useSavedPlaces';

export type PickMode = 'place' | 'me' | null;

interface MapProps {
  campus: Campus | null;
  /** Places students added themselves. Everything else is already named on the map. */
  addedPlaces: Location[];
  /** Whether the map's own place names, and the pins students added, are showing. */
  showPlaces: boolean;
  /** A name on the map was tapped. */
  onMapPlace: (place: MapSearchResult) => void;
  /** The person's own saved places, and whether their pins are showing. */
  saved: SavedPlace[];
  showSaved: boolean;
  onSavedSelect: (place: SavedPlace) => void;
  onSavePlace: (place: NewSavedPlace) => Promise<boolean>;
  shortcuts: CommunityShortcut[];
  selectedPlace: Location | null;
  onPlaceSelect: (place: Location | null) => void;
  onOpenDetails: () => void;
  leftOpen: boolean;
  rightOpen: boolean;
  searchPin: MapSearchResult | null;
  onClearSearchPin: () => void;
  onNavigate: (target: { name: string; lat: number; lng: number; locationId?: number }) => void;
  activeRoute: OrbitRouteResponse | null;
  /** Changes when the user starts a new trip, so live re-routing does not move the camera. */
  routeKey: string;
  liveFriends: LiveShareSession[];
  selectedEvent: EventRoom | null;
  onFriendSelect: (session: LiveShareSession) => void;
  pickMode: PickMode;
  onPickModeChange: (mode: PickMode) => void;
  onPick: (coords: LatLng) => void;
  /** A click on the map itself, not on a pin or card. */
  onBackgroundClick: () => void;
  userCoords: LiveUserCoords | null;
  /** The same position, or null when it is too vague to measure distances from. */
  measuredCoords: LiveUserCoords | null;
  isManualLocation: boolean;
  /** Seconds since the device last knew its position, or null while it does. */
  lastSeenS: number | null;
  locationStatus: LocationStatus;
  onLocate: () => void;
  focusTarget: { lat: number; lng: number; zoom?: number; ts: number } | null;
  onCenterChange: (center: LatLng) => void;
  eventsOpen: boolean;
  onToggleEvents: () => void;
}

// Vite does not serve or bundle MapLibre's worker by itself; without it the map stays blank.
maplibregl.setWorkerUrl(maplibreWorkerUrl);

// Default viewport center: University of Lagos (UNILAG) Akoka pilot area
const DEFAULT_CENTER: [number, number] = [3.3936, 6.5162];
const DEFAULT_ZOOM = 15.4;
const TRAFFIC_REFRESH_MS = 120000;

const THEMES: Array<{ value: MapTheme; label: string }> = [
  { value: 'streets', label: 'Streets' },
  { value: 'satellite', label: 'Satellite' },
  { value: 'dark', label: 'Dark' },
];
const THEME_KEY = 'orbitMapTheme';

function savedTheme(): MapTheme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return THEMES.find((t) => t.value === saved)?.value ?? 'streets';
  } catch {
    return 'streets';
  }
}

const collection = (features: Feature[]): FeatureCollection => ({
  type: 'FeatureCollection',
  features,
});
const lineFeature = (coordinates: number[][], properties = {}): Feature => ({
  type: 'Feature',
  properties,
  geometry: { type: 'LineString', coordinates },
});
const pointFeature = (coordinates: number[]): Feature => ({
  type: 'Feature',
  properties: {},
  geometry: { type: 'Point', coordinates },
});

function accuracyCircle({ lng, lat, accuracy }: LiveUserCoords): Feature {
  const degLat = accuracy / 111320;
  const degLng = degLat / Math.cos((lat * Math.PI) / 180);
  const ring = Array.from({ length: 65 }, (_, i) => {
    const t = (i / 64) * 2 * Math.PI;
    return [lng + degLng * Math.cos(t), lat + degLat * Math.sin(t)];
  });
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}

/** Keeps fly-to targets in the open part of the map, clear of the side panels. */
function panelPadding(open: { left: boolean; right: boolean }): maplibregl.PaddingOptions {
  if (window.innerWidth >= 1024) {
    return { top: 90, bottom: 90, left: open.left ? 340 : 20, right: open.right ? 390 : 20 };
  }
  return { top: 80, bottom: open.right ? window.innerHeight * 0.44 : 80, left: 20, right: 20 };
}

const DockButton: React.FC<{
  icon: IconName;
  label: string;
  active?: boolean;
  onClick: () => void;
  className?: string;
}> = ({ icon, label, active = false, onClick, className = '' }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    aria-pressed={active}
    title={label}
    className={`dock-button ${active ? 'dock-button-active' : ''} ${className}`}
  >
    <Icon name={icon} className="w-[18px] h-[18px]" />
  </button>
);

const NO_WEBGL_MESSAGE =
  'This browser cannot draw the map. Update it, turn on hardware acceleration, or try Chrome.';

export const Map: React.FC<MapProps> = ({
  campus,
  addedPlaces,
  showPlaces,
  onMapPlace,
  shortcuts,
  selectedPlace,
  onPlaceSelect,
  onOpenDetails,
  saved,
  showSaved,
  onSavedSelect,
  onSavePlace,
  leftOpen,
  rightOpen,
  searchPin,
  onClearSearchPin,
  onNavigate,
  activeRoute,
  routeKey,
  liveFriends,
  selectedEvent,
  onFriendSelect,
  pickMode,
  onPickModeChange,
  onPick,
  onBackgroundClick,
  userCoords,
  measuredCoords,
  isManualLocation,
  lastSeenS,
  locationStatus,
  onLocate,
  focusTarget,
  onCenterChange,
  eventsOpen,
  onToggleEvents,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleReadyRef = useRef(false);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const fittedRouteRef = useRef('');
  // On: the map keeps the person in the middle as they move, until they move the map themselves
  const [following, setFollowing] = useState(false);
  const handlersRef = useRef({
    pickMode,
    onPick,
    onBackgroundClick,
    onCenterChange,
    onMapPlace,
  });
  const panelsRef = useRef({ left: leftOpen, right: rightOpen });

  const [theme, setTheme] = useState<MapTheme>(savedTheme);
  const loadedThemeRef = useRef<MapTheme>(theme);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(true);
  const [showTraffic, setShowTraffic] = useState(TRAFFIC_ENABLED);
  const [tilted, setTilted] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  // Bumped whenever a style finishes loading, so every overlay below is drawn again on top of it.
  const [styleVersion, setStyleVersion] = useState(0);
  const popupEl = useMemo(() => document.createElement('div'), []);

  useEffect(() => {
    handlersRef.current = { pickMode, onPick, onBackgroundClick, onCenterChange, onMapPlace };
    if (mapRef.current) mapRef.current.getCanvas().style.cursor = pickMode ? 'crosshair' : '';
  }, [pickMode, onPick, onBackgroundClick, onCenterChange, onMapPlace]);

  // Give the map the space a panel leaves, in step with the panel sliding (see --slide in index.css)
  useEffect(() => {
    const before = panelsRef.current;
    if (before.left === leftOpen && before.right === rightOpen) return;
    panelsRef.current = { left: leftOpen, right: rightOpen };
    mapRef.current?.easeTo({
      padding: panelPadding(panelsRef.current),
      duration: 460,
      easing: (t) => 1 - (1 - t) ** 4,
    });
  }, [leftOpen, rightOpen]);

  // Create the map once
  useEffect(() => {
    if (!containerRef.current) return;
    const settleIn = !prefersReducedMotion();
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: getMapStyle(loadedThemeRef.current),
        center: DEFAULT_CENTER,
        zoom: settleIn ? DEFAULT_ZOOM - 1.3 : DEFAULT_ZOOM,
        bearing: settleIn ? -18 : 0,
        maxPitch: 70,
        attributionControl: false,
      });
    } catch {
      // Without WebGL2 the map cannot start, but the rest of the app still can
      setMapError(NO_WEBGL_MESSAGE);
      return;
    }
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    map.setPadding(panelPadding(panelsRef.current));

    const reportCenter = () => {
      const { lat, lng } = map.getCenter();
      handlersRef.current.onCenterChange({ lat, lng });
    };
    const onResize = () => map.setPadding(panelPadding(panelsRef.current));

    // The one opening move: the city turns and settles onto campus
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    if (settleIn) {
      const startZoom = map.getZoom();
      const startLng = map.getCenter().lng;
      let done = false;
      const settle = () => {
        if (done) return;
        done = true;
        // Leave the camera alone if something already moved it
        if (map.isMoving() || map.getZoom() !== startZoom) return;
        if (Math.abs(map.getCenter().lng - startLng) > 0.0005) return;
        map.easeTo({
          center: DEFAULT_CENTER,
          zoom: DEFAULT_ZOOM,
          bearing: 0,
          duration: 1700,
          easing: (t) => 1 - (1 - t) ** 4,
        });
      };
      map.once('load', settle);
      settleTimer = setTimeout(settle, 4000);
    }

    map.on('style.load', () => {
      styleReadyRef.current = true;
      setMapError(null);
      showMapNamesEarlier(map);
      setStyleVersion((v) => v + 1);
    });
    map.on('click', (e) => {
      if (handlersRef.current.pickMode) {
        handlersRef.current.onPick({ lat: e.lngLat.lat, lng: e.lngLat.lng });
        return;
      }
      const place = mapPlaceAt(map, e.point);
      if (place) handlersRef.current.onMapPlace(place);
      else handlersRef.current.onBackgroundClick();
    });
    map.on('mousemove', (e) => {
      if (handlersRef.current.pickMode || map.isMoving()) return;
      map.getCanvas().style.cursor = mapPlaceAt(map, e.point) ? 'pointer' : '';
    });
    map.on('dragstart', () => setFollowing(false));
    // Two-finger movement ends many times a second, so wait until the map comes to rest
    let restTimer: ReturnType<typeof setTimeout> | undefined;
    map.on('moveend', () => {
      clearTimeout(restTimer);
      restTimer = setTimeout(() => {
        reportCenter();
        hideCrowdedLabels(map);
      }, 120);
    });
    const disableTrackpadPan = enableTrackpadPan(map, () => setFollowing(false));
    map.on('error', () => {
      if (!styleReadyRef.current) {
        setMapError('The map could not load. Check your internet connection.');
      }
    });
    window.addEventListener('resize', onResize);
    reportCenter();
    mapRef.current = map;

    return () => {
      clearTimeout(settleTimer);
      clearTimeout(restTimer);
      disableTrackpadPan();
      window.removeEventListener('resize', onResize);
      userMarkerRef.current = null;
      styleReadyRef.current = false;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    // The text that sits directly on the map switches colour with it (see index.css)
    document.documentElement.dataset.map = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Private browsing: the choice lasts until the page closes.
    }
    const map = mapRef.current;
    if (!map || loadedThemeRef.current === theme) return;
    loadedThemeRef.current = theme;
    styleReadyRef.current = false;
    map.setStyle(getMapStyle(theme), { diff: false });
  }, [theme]);

  useEffect(() => {
    if (mapRef.current && styleReadyRef.current) showMapNames(mapRef.current, showPlaces);
  }, [showPlaces, styleVersion]);

  /** Updates one overlay, creating its source and layers the first time (or after a style change). */
  const setOverlay = useCallback(
    (id: string, features: Feature[], layers: Array<Record<string, unknown>>) => {
      const map = mapRef.current;
      if (!map || !styleReadyRef.current) return;
      const source = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
      if (source) {
        source.setData(collection(features));
        return;
      }
      map.addSource(id, { type: 'geojson', data: collection(features) });
      layers.forEach((layer, i) =>
        map.addLayer({ id: `${id}-${i}`, source: id, ...layer } as maplibregl.LayerSpecification),
      );
    },
    [],
  );

  // Live traffic: road speeds plus incidents, refreshed every two minutes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !TRAFFIC_ENABLED || !showTraffic) return;
    // Keep road and place names readable above the traffic colours
    const before = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id;
    const layers = [
      { id: 'orbit-traffic-flow', tiles: TRAFFIC_FLOW_TILES },
      { id: 'orbit-traffic-incidents', tiles: TRAFFIC_INCIDENT_TILES },
    ];
    layers.forEach(({ id, tiles }) => {
      map.addSource(id, {
        type: 'raster',
        tiles: [tiles],
        tileSize: 256,
        attribution: '© TomTom',
      });
      map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 0.9 } }, before);
    });
    const timer = setInterval(() => {
      if (document.hidden || !styleReadyRef.current) return;
      layers.forEach(({ id }) => {
        if (map.getSource(id)) map.refreshTiles(id);
      });
    }, TRAFFIC_REFRESH_MS);
    return () => {
      clearInterval(timer);
      if (mapRef.current !== map || !styleReadyRef.current) return;
      layers.forEach(({ id }) => {
        if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(id)) map.removeSource(id);
      });
    };
  }, [showTraffic, styleVersion]);

  // Community shortcuts: light dashes with a node at each end
  useEffect(() => {
    const visible = showShortcuts ? shortcuts.filter((s) => s.coordinates.length >= 2) : [];
    setOverlay(
      'orbit-shortcuts',
      visible.map((s) => lineFeature(s.coordinates, { day: s.daytime_only })),
      [
        {
          type: 'line',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': 'rgba(8,12,11,0.55)', 'line-width': 7 },
        },
        {
          type: 'line',
          layout: { 'line-join': 'round' },
          paint: {
            'line-color': ['case', ['get', 'day'], '#ffc078', '#f2f2ee'],
            'line-width': 3,
            'line-dasharray': [2.5, 1],
          },
        },
      ],
    );
    setOverlay(
      'orbit-shortcut-nodes',
      visible.flatMap((s) => [
        pointFeature(s.coordinates[0]),
        pointFeature(s.coordinates[s.coordinates.length - 1]),
      ]),
      [
        {
          type: 'circle',
          paint: {
            'circle-radius': 4,
            'circle-color': '#101514',
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 2,
          },
        },
      ],
    );
  }, [shortcuts, showShortcuts, styleVersion, setOverlay]);

  // Active route
  useEffect(() => {
    const coords = activeRoute?.geometry.coordinates ?? [];
    const has = coords.length >= 2;
    const turns = (activeRoute?.steps ?? []).map((s) => pointFeature(s.coordinate));
    const isNew = has && fittedRouteRef.current !== routeKey;
    const estimate = activeRoute?.is_estimate ?? false;
    const line = (part: [number, number][]) => lineFeature(part, { estimate });
    const draw = isNew && !estimate && !prefersReducedMotion();
    setOverlay('orbit-route', has && !draw ? [line(coords)] : [], [
      {
        type: 'line',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': 'rgba(8,12,11,0.7)', 'line-width': 10 },
        filter: ['!', ['get', 'estimate']],
      },
      {
        type: 'line',
        filter: ['!', ['get', 'estimate']],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#d6f26b', 'line-width': 5 },
      },
      {
        // Only a direction, not a path: thin, grey and dotted
        type: 'line',
        filter: ['get', 'estimate'],
        paint: { 'line-color': '#5d6864', 'line-width': 3, 'line-dasharray': [1.5, 2] },
      },
    ]);
    setOverlay('orbit-route-nodes', has && !draw && !estimate ? turns : [], [
      {
        type: 'circle',
        paint: {
          'circle-radius': 3.5,
          'circle-color': '#ffffff',
          'circle-stroke-color': '#101514',
          'circle-stroke-width': 2,
        },
      },
    ]);
    const map = mapRef.current;
    if (!has) fittedRouteRef.current = '';
    if (!map || !isNew) return;
    const bounds = new maplibregl.LngLatBounds();
    coords.forEach((c) => bounds.extend(c));
    map.fitBounds(bounds, { padding: 50, maxZoom: 17, duration: 900 });
    if (!draw) {
      fittedRouteRef.current = routeKey;
      return;
    }

    // Draw the route from start to finish, then mark its turns
    const source = (id: string) => map.getSource(id) as maplibregl.GeoJSONSource | undefined;
    const startedAt = performance.now() + 350;
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, now - startedAt) / 1200);
      const share = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
      source('orbit-route')?.setData(collection([line(sliceLine(coords, share))]));
      if (t < 1) {
        frame = requestAnimationFrame(step);
        return;
      }
      fittedRouteRef.current = routeKey;
      source('orbit-route-nodes')?.setData(collection(turns));
    });
    return () => cancelAnimationFrame(frame);
  }, [activeRoute, routeKey, styleVersion, setOverlay]);

  // The user's position, with a circle showing how sure the device is
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    setOverlay(
      'orbit-accuracy',
      userCoords && userCoords.accuracy > 0 ? [accuracyCircle(userCoords)] : [],
      [
        { type: 'fill', paint: { 'fill-color': '#6cb4ff', 'fill-opacity': 0.12 } },
        {
          type: 'line',
          paint: { 'line-color': '#9accff', 'line-width': 1.5, 'line-opacity': 0.6 },
        },
      ],
    );
    if (!userCoords) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      return;
    }
    if (!userMarkerRef.current) {
      const el = document.createElement('div');
      el.className = 'orbit-gps-dot';
      el.setAttribute('aria-label', 'You are here');
      el.innerHTML =
        '<span class="orbit-gps-pulse"></span><span class="orbit-gps-core"></span><span class="orbit-gps-note"></span>';
      userMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([userCoords.lng, userCoords.lat])
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([userCoords.lng, userCoords.lat]);
    }
    userMarkerRef.current
      .getElement()
      .classList.toggle('orbit-gps-guess', userCoords.accuracy > APPROXIMATE_ACCURACY_M);
  }, [userCoords, styleVersion, setOverlay]);

  // On a trip with a good position, show the whole route first, then go along with the person
  const canFollow = userCoords !== null && userCoords.accuracy > 0 && userCoords.accuracy <= 50;
  const onTrip = activeRoute !== null;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !onTrip || !routeKey || !canFollow) return;
    const timer = setTimeout(() => setFollowing(true), 3200);
    const cancel = () => clearTimeout(timer);
    map.on('dragstart', cancel);
    return () => {
      cancel();
      map.off('dragstart', cancel);
    };
  }, [onTrip, routeKey, canFollow]);

  // Say when the dot is not live
  useEffect(() => {
    const el = userMarkerRef.current?.getElement();
    if (!el) return;
    el.classList.toggle('orbit-gps-lost', lastSeenS !== null);
    el.classList.toggle('orbit-gps-manual', isManualLocation);
    el.querySelector('.orbit-gps-note')!.textContent =
      lastSeenS !== null
        ? `Last seen ${formatDuration(lastSeenS).replace('< 1 min', `${lastSeenS} s`)} ago`
        : isManualLocation
          ? 'Set by you'
          : '';
  }, [lastSeenS, isManualLocation, userCoords]);

  // Follow the person: the first move also zooms in, later ones only glide along
  const followedRef = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!following) followedRef.current = false;
    if (!following || !map || !userCoords) return;
    if (followedRef.current) {
      map.easeTo({ center: [userCoords.lng, userCoords.lat], duration: 900 });
    } else {
      followedRef.current = true;
      flyToUser(map, userCoords);
    }
  }, [following, userCoords]);

  useEffect(() => {
    if (!focusTarget) return;
    setFollowing(false);
    mapRef.current?.flyTo({
      center: [focusTarget.lng, focusTarget.lat],
      zoom: focusTarget.zoom ?? 18,
      duration: 900,
    });
  }, [focusTarget]);

  // White card anchored to the selected place or map search result
  const cardTarget = useMemo(() => {
    if (selectedPlace) return { lat: selectedPlace.latitude, lng: selectedPlace.longitude };
    return searchPin ? { lat: searchPin.lat, lng: searchPin.lng } : null;
  }, [selectedPlace, searchPin]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !cardTarget) return;
    setFollowing(false);
    const popup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      className: 'orbit-popup',
      maxWidth: 'none',
      offset: 26,
    })
      .setLngLat([cardTarget.lng, cardTarget.lat])
      .setDOMContent(popupEl)
      .addTo(map);
    map.flyTo({
      center: [cardTarget.lng, cardTarget.lat],
      zoom: Math.max(map.getZoom(), 16.8),
      duration: 900,
    });
    return () => {
      popup.remove();
    };
  }, [cardTarget, popupEl]);

  // Places students added
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = (showPlaces ? addedPlaces : []).map((loc) => {
      const meta = PLACE_TYPES[loc.type];
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'orbit-pin';
      el.dataset.place = String(loc.id);
      el.setAttribute('aria-label', `${loc.name}, ${meta.label}`);
      el.style.setProperty('--pin', meta.color);
      el.innerHTML = `
        <span class="orbit-pin-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${meta.icon}"/></svg>
          ${loc.confirmation_count > 0 ? `<span class="orbit-pin-badge">${loc.confirmation_count}</span>` : ''}
        </span>
        <span class="orbit-pin-label"></span>`;
      el.querySelector('.orbit-pin-label')!.textContent = loc.name;
      el.addEventListener('click', (e) => {
        if (handlersRef.current.pickMode) return;
        e.stopPropagation();
        onPlaceSelect(loc);
      });
      return new maplibregl.Marker({ element: el })
        .setLngLat([loc.longitude, loc.latitude])
        .addTo(map);
    });
    hideCrowdedLabels(map);
    return () => markers.forEach((m) => m.remove());
  }, [addedPlaces, showPlaces, onPlaceSelect]);

  // The person's saved places
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !showSaved) return;
    const markers = saved.map((place) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'orbit-pin orbit-pin-saved';
      el.setAttribute('aria-label', `${place.name}, saved by you`);
      el.innerHTML = `
        <span class="orbit-pin-icon">
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4h10a1 1 0 011 1v15l-6-4-6 4V5a1 1 0 011-1z"/></svg>
        </span>
        <span class="orbit-pin-label"></span>`;
      el.querySelector('.orbit-pin-label')!.textContent = place.name;
      el.addEventListener('click', (e) => {
        if (handlersRef.current.pickMode) return;
        e.stopPropagation();
        onSavedSelect(place);
      });
      return new maplibregl.Marker({ element: el })
        .setLngLat([place.longitude, place.latitude])
        .addTo(map);
    });
    hideCrowdedLabels(map);
    return () => markers.forEach((m) => m.remove());
  }, [saved, showSaved, onSavedSelect]);

  const selectedId = selectedPlace?.id;
  useEffect(() => {
    mapRef.current
      ?.getContainer()
      .querySelectorAll<HTMLElement>('.orbit-pin')
      .forEach((el) =>
        el.classList.toggle('orbit-pin-selected', el.dataset.place === String(selectedId)),
      );
  }, [selectedId, addedPlaces, showPlaces]);

  // Map search result marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !cardTarget) return;
    const el = document.createElement('div');
    el.className = 'orbit-search-pin';
    const marker = new maplibregl.Marker({ element: el })
      .setLngLat([cardTarget.lng, cardTarget.lat])
      .addTo(map);
    return () => {
      marker.remove();
    };
  }, [cardTarget]);

  // Selected event marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedEvent) return;
    const el = document.createElement('div');
    el.className = 'orbit-event-badge';
    el.textContent = selectedEvent.title;
    const marker = new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -24] })
      .setLngLat([selectedEvent.longitude, selectedEvent.latitude])
      .addTo(map);
    return () => {
      marker.remove();
    };
  }, [selectedEvent]);

  // Live friends
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = liveFriends.flatMap((sess) => {
      if (sess.last_latitude === null || sess.last_longitude === null) return [];
      const name = sess.user_info.name || sess.user_info.username;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'orbit-friend-pin';
      el.setAttribute('aria-label', `Locate ${name}`);
      el.innerHTML =
        '<span class="orbit-friend-avatar"></span><span class="orbit-friend-tag"></span>';
      el.querySelector('.orbit-friend-avatar')!.textContent = name.slice(0, 1).toUpperCase();
      el.querySelector('.orbit-friend-tag')!.textContent = sess.micro_zone
        ? `${name} · ${sess.micro_zone}`
        : name;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onFriendSelect(sess);
      });
      return [
        new maplibregl.Marker({ element: el })
          .setLngLat([sess.last_longitude, sess.last_latitude])
          .addTo(map),
      ];
    });
    return () => markers.forEach((m) => m.remove());
  }, [liveFriends, onFriendSelect]);

  const handleLocate = () => {
    setFollowing(!(following && userCoords));
    onLocate();
  };

  const handleTilt = () => {
    mapRef.current?.easeTo({
      pitch: tilted ? 0 : 48,
      bearing: tilted ? 0 : -14,
      duration: 700,
    });
    setTilted(!tilted);
  };

  return (
    <div className="absolute inset-0 bg-[#0d1211]">
      <div ref={containerRef} className="h-full w-full" />
      <div className="map-vignette" aria-hidden="true" />

      {createPortal(
        selectedPlace ? (
          <MapPlaceCard
            key={`place-${selectedPlace.id}`}
            place={selectedPlace}
            saved={savedAt(saved, selectedPlace.latitude, selectedPlace.longitude)}
            onSave={onSavePlace}
            userCoords={measuredCoords}
            onClose={() => onPlaceSelect(null)}
            onDetails={onOpenDetails}
            onNavigate={() =>
              onNavigate({
                name: selectedPlace.name,
                lat: selectedPlace.latitude,
                lng: selectedPlace.longitude,
                locationId: selectedPlace.id,
              })
            }
          />
        ) : searchPin ? (
          <MapPlaceCard
            key={searchPin.id}
            result={searchPin}
            saved={savedAt(saved, searchPin.lat, searchPin.lng)}
            onSave={onSavePlace}
            userCoords={measuredCoords}
            onClose={onClearSearchPin}
            onNavigate={() => onNavigate(searchPin)}
          />
        ) : null,
        popupEl,
      )}

      {/* Controls */}
      <div className="map-dock">
        {themeMenuOpen && (
          <div className="menu-in glass-effect rounded-full">
            <PillTabs
              label="Map look"
              options={THEMES}
              value={theme}
              onChange={setTheme}
              className="!bg-transparent"
            />
          </div>
        )}
        <div className="flex items-center gap-2">
          <DockButton icon="plus" label="Zoom in" onClick={() => mapRef.current?.zoomIn()} />
          <DockButton icon="minus" label="Zoom out" onClick={() => mapRef.current?.zoomOut()} />
          <DockButton
            icon="layers"
            label="Change map look"
            active={themeMenuOpen}
            onClick={() => setThemeMenuOpen((v) => !v)}
          />
          {TRAFFIC_ENABLED && (
            <DockButton
              icon="traffic"
              label={showTraffic ? 'Hide live traffic' : 'Show live traffic'}
              active={showTraffic}
              onClick={() => setShowTraffic((v) => !v)}
            />
          )}
          {!GUEST_MODE && (
            <DockButton
              icon="route"
              label={showShortcuts ? 'Hide shortcuts' : 'Show shortcuts'}
              active={showShortcuts}
              onClick={() => setShowShortcuts((v) => !v)}
            />
          )}
          {!GUEST_MODE && (
            <DockButton
              icon="pin-plus"
              label="Add a missing place"
              active={pickMode === 'place'}
              onClick={() => onPickModeChange(pickMode === 'place' ? null : 'place')}
            />
          )}
          {!GUEST_MODE && (
            <DockButton
              icon="calendar"
              label={eventsOpen ? 'Hide events' : 'Show events'}
              active={eventsOpen}
              onClick={onToggleEvents}
              className="hidden lg:flex"
            />
          )}
          <DockButton
            icon="cube"
            label={tilted ? 'Look straight down' : 'Tilt the map'}
            active={tilted}
            onClick={handleTilt}
            className="hidden sm:flex"
          />
          <DockButton
            icon="locate"
            label={
              locationStatus === 'locating'
                ? 'Finding you'
                : following
                  ? 'Stop following me'
                  : isManualLocation
                    ? 'Go to the position you set'
                    : 'Follow me as I move'
            }
            active={following && userCoords !== null}
            onClick={handleLocate}
            className={locationStatus === 'locating' ? 'animate-pulse' : ''}
          />
        </div>
      </div>

      {(pickMode || mapError) && (
        <div className="map-notice glass-effect rounded-full pl-5 pr-2 py-2 flex items-center gap-3 text-[13px]">
          <span>
            {pickMode === 'me'
              ? 'Click the map where you are now'
              : pickMode === 'place'
                ? `Click the map where the missing place is${campus ? '' : ' (needs the Orbit server)'}`
                : mapError}
          </span>
          {pickMode && (
            <button type="button" onClick={() => onPickModeChange(null)} className="btn-quiet">
              Cancel
            </button>
          )}
        </div>
      )}
    </div>
  );
};

/** Shows as many place names as fit without covering another name or marker. */
function hideCrowdedLabels(map: maplibregl.Map) {
  const pins = [...map.getContainer().querySelectorAll<HTMLElement>('.orbit-pin')].map((pin) => ({
    pin,
    icon: pin.querySelector('.orbit-pin-icon')!.getBoundingClientRect(),
    label: pin.querySelector('.orbit-pin-label')!.getBoundingClientRect(),
  }));
  const overlaps = (a: DOMRect, b: DOMRect) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const shown: DOMRect[] = [];
  pins.forEach(({ pin, label }) => {
    const crowded =
      shown.some((other) => overlaps(other, label)) ||
      pins.some((other) => other.pin !== pin && overlaps(other.icon, label));
    pin.classList.toggle('orbit-pin-crowded', crowded);
    if (!crowded) shown.push(label);
  });
}

function flyToUser(map: maplibregl.Map, { lng, lat, accuracy }: LiveUserCoords) {
  // Zoom out far enough to show the whole circle when the device is unsure.
  const zoom = accuracy > 0 ? Math.min(17, 24.5 - Math.log2(Math.max(accuracy, 20) * 2)) : 17;
  map.flyTo({ center: [lng, lat], zoom, duration: 1000 });
}
