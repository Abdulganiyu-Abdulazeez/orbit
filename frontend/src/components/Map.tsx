import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { LiveUserCoords } from '../hooks/useAutoMapper';
import type {
  Campus,
  CommunityShortcut,
  EventRoom,
  LiveShareSession,
  Location,
  LocationType,
  OrbitRouteResponse,
} from '../services/api';

interface MapProps {
  campus: Campus | null;
  locations: Location[];
  shortcuts: CommunityShortcut[];
  selectedPlace: Location | null;
  onPlaceSelect: (place: Location) => void;
  activeRoute: OrbitRouteResponse | null;
  liveFriends: LiveShareSession[];
  selectedEvent: EventRoom | null;
  onFriendSelect: (session: LiveShareSession) => void;
  isPickingLocation: boolean;
  onMapPickLocation: (coords: { lat: number; lng: number }) => void;
  onCancelPickLocation: () => void;
  onUserCoordsChange: (coords: LiveUserCoords | null) => void;
  focusTarget: { lat: number; lng: number; zoom?: number; ts: number } | null;
}

type MapTheme = 'dark' | 'osm';

// Default viewport center: University of Lagos (UNILAG) Akoka pilot area
const DEFAULT_CENTER: [number, number] = [3.3898, 6.5158];
const DEFAULT_ZOOM = 15.5;

const CUSTOM_STYLE_URL = (import.meta.env.VITE_MAP_STYLE_URL || '').trim();
const OSM_LIBERTY_STYLE = CUSTOM_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty';
const DARK_OSM_STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

const ACCURACY_SOURCE_ID = 'orbit-user-accuracy';
const ACCURACY_FILL_LAYER_ID = 'orbit-user-accuracy-fill';
const ACCURACY_STROKE_LAYER_ID = 'orbit-user-accuracy-stroke';

const SHORTCUTS_SOURCE_ID = 'orbit-shortcuts';
const SHORTCUTS_LAYER_ID = 'orbit-shortcuts-line';

const ROUTE_SOURCE_ID = 'orbit-active-route';
const ROUTE_GLOW_LAYER_ID = 'orbit-active-route-glow';
const ROUTE_LINE_LAYER_ID = 'orbit-active-route-line';

const TYPE_COLOR: Record<LocationType, string> = {
  lecture_hall: '#3b82f6',
  library: '#a855f7',
  hostel: '#10b981',
  facility: '#f59e0b',
  venue: '#f43f5e',
  eatery: '#fb923c',
  gate: '#eab308',
  landmark: '#06b6d4',
  transport_stop: '#14b8a6',
  hangout: '#ec4899',
  shortcut_node: '#22d3ee',
  other: '#94a3b8',
};

function createCircleGeoJSON(lng: number, lat: number, radiusMeters: number, steps = 48) {
  const clampedRadius = Math.max(5, Math.min(radiusMeters, 500));
  const latRad = (lat * Math.PI) / 180;
  const degLat = clampedRadius / 111320;
  const degLng = clampedRadius / (111320 * Math.cos(latRad));

  const coordinates: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const theta = (i / steps) * 2 * Math.PI;
    coordinates.push([lng + degLng * Math.cos(theta), lat + degLat * Math.sin(theta)]);
  }

  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: {
          type: 'Polygon' as const,
          coordinates: [coordinates],
        },
      },
    ],
  };
}

export const Map: React.FC<MapProps> = ({
  campus,
  locations,
  shortcuts,
  selectedPlace,
  onPlaceSelect,
  activeRoute,
  liveFriends,
  selectedEvent,
  onFriendSelect,
  isPickingLocation,
  onMapPickLocation,
  onCancelPickLocation,
  onUserCoordsChange,
  focusTarget,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const locationMarkersRef = useRef<maplibregl.Marker[]>([]);
  const friendMarkersRef = useRef<maplibregl.Marker[]>([]);
  const eventMarkerRef = useRef<maplibregl.Marker | null>(null);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const styleReadyRef = useRef(false);
  const pickingRef = useRef(isPickingLocation);
  const onPickRef = useRef(onMapPickLocation);

  const [mapTheme, setMapTheme] = useState<MapTheme>('osm');
  const [showShortcuts, setShowShortcuts] = useState(true);
  const [mapError, setMapError] = useState<string | null>(null);
  const [userCoords, setUserCoords] = useState<LiveUserCoords | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'active' | 'error'>('idle');
  const [gpsError, setGpsError] = useState<string | null>(null);

  useEffect(() => {
    pickingRef.current = isPickingLocation;
    onPickRef.current = onMapPickLocation;
    if (mapRef.current) {
      mapRef.current.getCanvas().style.cursor = isPickingLocation ? 'crosshair' : '';
    }
  }, [isPickingLocation, onMapPickLocation]);

  const initialCenter = useMemo<[number, number]>(() => {
    if (selectedPlace) return [selectedPlace.longitude, selectedPlace.latitude];
    if (campus) return [campus.longitude, campus.latitude];
    if (locations.length > 0) return [locations[0].longitude, locations[0].latitude];
    return DEFAULT_CENTER;
  }, [campus, locations, selectedPlace]);

  const syncUserAccuracyLayer = useCallback((map: maplibregl.Map, coords: LiveUserCoords | null) => {
    if (!styleReadyRef.current) return;
    const data = coords
      ? createCircleGeoJSON(coords.lng, coords.lat, coords.accuracy)
      : { type: 'FeatureCollection' as const, features: [] };

    const existing = map.getSource(ACCURACY_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (existing) {
      existing.setData(data);
      return;
    }

    map.addSource(ACCURACY_SOURCE_ID, { type: 'geojson', data });
    map.addLayer({
      id: ACCURACY_FILL_LAYER_ID,
      type: 'fill',
      source: ACCURACY_SOURCE_ID,
      paint: { 'fill-color': '#3b82f6', 'fill-opacity': 0.14 },
    });
    map.addLayer({
      id: ACCURACY_STROKE_LAYER_ID,
      type: 'line',
      source: ACCURACY_SOURCE_ID,
      paint: { 'line-color': '#60a5fa', 'line-width': 1.5, 'line-opacity': 0.45 },
    });
  }, []);

  const syncShortcutsLayer = useCallback(
    (map: maplibregl.Map, items: CommunityShortcut[], visible: boolean) => {
      if (!styleReadyRef.current) return;
      const features = visible
        ? items
            .filter((sc) => sc.coordinates.length >= 2)
            .map((sc) => ({
              type: 'Feature' as const,
              properties: {
                id: sc.id,
                name: sc.name,
                daytime_only: sc.daytime_only,
              },
              geometry: {
                type: 'LineString' as const,
                coordinates: sc.coordinates,
              },
            }))
        : [];

      const data = { type: 'FeatureCollection' as const, features };
      const existing = map.getSource(SHORTCUTS_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(data);
        return;
      }

      map.addSource(SHORTCUTS_SOURCE_ID, { type: 'geojson', data });
      map.addLayer({
        id: SHORTCUTS_LAYER_ID,
        type: 'line',
        source: SHORTCUTS_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['case', ['get', 'daytime_only'], '#f59e0b', '#22d3ee'],
          'line-width': 3.5,
          'line-dasharray': [2, 1.5],
          'line-opacity': 0.85,
        },
      });
    },
    []
  );

  const syncRouteLayer = useCallback((map: maplibregl.Map, route: OrbitRouteResponse | null) => {
    if (!styleReadyRef.current) return;
    const features =
      route && route.geometry.coordinates.length >= 2
        ? [
            {
              type: 'Feature' as const,
              properties: {},
              geometry: route.geometry,
            },
          ]
        : [];

    const data = { type: 'FeatureCollection' as const, features };
    const existing = map.getSource(ROUTE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (existing) {
      existing.setData(data);
      return;
    }

    map.addSource(ROUTE_SOURCE_ID, { type: 'geojson', data });
    map.addLayer({
      id: ROUTE_GLOW_LAYER_ID,
      type: 'line',
      source: ROUTE_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#3b82f6', 'line-width': 10, 'line-opacity': 0.25 },
    });
    map.addLayer({
      id: ROUTE_LINE_LAYER_ID,
      type: 'line',
      source: ROUTE_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#60a5fa', 'line-width': 4.5, 'line-opacity': 0.95 },
    });
  }, []);

  // Initialize MapLibre GL JS instance
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: OSM_LIBERTY_STYLE,
      center: initialCenter,
      zoom: DEFAULT_ZOOM,
      pitch: 0,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 100, unit: 'metric' }), 'bottom-right');

    map.on('style.load', () => {
      styleReadyRef.current = true;
      setMapError(null);
      syncUserAccuracyLayer(map, userCoords);
      syncShortcutsLayer(map, shortcuts, showShortcuts);
      syncRouteLayer(map, activeRoute);
    });

    map.on('click', (e) => {
      if (pickingRef.current) {
        onPickRef.current({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      }
    });

    map.on('error', (event) => {
      if (!styleReadyRef.current && event.error) {
        setMapError('Unable to load OpenStreetMap tiles. Check your internet connection.');
      }
    });

    mapRef.current = map;

    return () => {
      locationMarkersRef.current.forEach((m) => m.remove());
      locationMarkersRef.current = [];
      friendMarkersRef.current.forEach((m) => m.remove());
      friendMarkersRef.current = [];
      eventMarkerRef.current?.remove();
      userMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
      styleReadyRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch map style
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const targetStyle = mapTheme === 'dark' ? DARK_OSM_STYLE : OSM_LIBERTY_STYLE;
    styleReadyRef.current = false;
    map.setStyle(targetStyle);
    const onStyleLoad = () => {
      styleReadyRef.current = true;
      syncUserAccuracyLayer(map, userCoords);
      syncShortcutsLayer(map, shortcuts, showShortcuts);
      syncRouteLayer(map, activeRoute);
    };
    map.once('style.load', onStyleLoad);
    return () => {
      map.off('style.load', onStyleLoad);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapTheme]);

  // Sync shortcuts overlay
  useEffect(() => {
    if (mapRef.current) {
      syncShortcutsLayer(mapRef.current, shortcuts, showShortcuts);
    }
  }, [shortcuts, showShortcuts, syncShortcutsLayer]);

  // Sync active route polyline & fit bounds
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    syncRouteLayer(map, activeRoute);
    if (activeRoute && activeRoute.geometry.coordinates.length >= 2) {
      const bounds = new maplibregl.LngLatBounds();
      activeRoute.geometry.coordinates.forEach((pt) => bounds.extend([pt[0], pt[1]]));
      map.fitBounds(bounds, { padding: 80, maxZoom: 17.5, duration: 700 });
    }
  }, [activeRoute, syncRouteLayer]);

  // Fly to external focusTarget (friend or event)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    map.flyTo({
      center: [focusTarget.lng, focusTarget.lat],
      zoom: focusTarget.zoom ?? 18,
      duration: 850,
    });
  }, [focusTarget]);

  // Fly to selected place
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedPlace) return;
    map.flyTo({
      center: [selectedPlace.longitude, selectedPlace.latitude],
      zoom: 17.5,
      duration: 800,
    });
  }, [selectedPlace]);

  // Render Orbit location pins
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    locationMarkersRef.current.forEach((m) => m.remove());
    locationMarkersRef.current = [];

    locations.forEach((loc) => {
      const isSelected = selectedPlace?.id === loc.id;
      const color = TYPE_COLOR[loc.type] || '#3b82f6';

      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'orbit-map-pin group';
      el.setAttribute('aria-label', loc.name);
      el.innerHTML = `
        <span class="orbit-pin-dot" style="background:${color};${
          isSelected ? 'transform:scale(1.35);box-shadow:0 0 0 6px rgba(59,130,246,0.35);' : ''
        }"></span>
        <span class="orbit-pin-label ${isSelected ? 'orbit-pin-label-active' : ''}"></span>
      `;
      const labelEl = el.querySelector('.orbit-pin-label');
      if (labelEl) labelEl.textContent = loc.name;

      el.addEventListener('click', (e) => {
        if (pickingRef.current) return;
        e.stopPropagation();
        onPlaceSelect(loc);
      });

      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([loc.longitude, loc.latitude])
        .addTo(map);
      locationMarkersRef.current.push(marker);
    });
  }, [locations, selectedPlace, onPlaceSelect]);

  // Render Selected Event Venue beacon
  useEffect(() => {
    const map = mapRef.current;
    eventMarkerRef.current?.remove();
    eventMarkerRef.current = null;
    if (!map || !selectedEvent) return;

    const el = document.createElement('div');
    el.className = 'orbit-event-pin';
    el.innerHTML = `<span class="orbit-event-badge"></span>`;
    const badge = el.querySelector('.orbit-event-badge');
    if (badge) badge.textContent = `🎉 ${selectedEvent.title}`;

    eventMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'bottom' })
      .setLngLat([selectedEvent.longitude, selectedEvent.latitude])
      .addTo(map);
  }, [selectedEvent]);

  // Render Live Friend Avatars on Map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    friendMarkersRef.current.forEach((m) => m.remove());
    friendMarkersRef.current = [];

    liveFriends.forEach((sess) => {
      if (sess.last_latitude === null || sess.last_longitude === null) return;

      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'orbit-friend-pin';
      el.setAttribute('aria-label', `Locate ${sess.user_info.name}`);
      const initial = (sess.user_info.name || sess.user_info.username).slice(0, 1).toUpperCase();
      el.innerHTML = `
        <span class="orbit-friend-avatar">${initial}</span>
        <span class="orbit-friend-tag"></span>
      `;
      const tag = el.querySelector('.orbit-friend-tag');
      if (tag) {
        tag.textContent = sess.micro_zone
          ? `${sess.user_info.name} • ${sess.micro_zone}`
          : sess.user_info.name;
      }

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onFriendSelect(sess);
      });

      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([sess.last_longitude, sess.last_latitude])
        .addTo(map);
      friendMarkersRef.current.push(marker);
    });
  }, [liveFriends, onFriendSelect]);

  // Render user live GPS dot & propagate to parent
  useEffect(() => {
    onUserCoordsChange(userCoords);
    const map = mapRef.current;
    if (!map) return;

    if (!userCoords) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      syncUserAccuracyLayer(map, null);
      return;
    }

    if (!userMarkerRef.current) {
      const el = document.createElement('div');
      el.className = 'orbit-gps-dot';
      el.innerHTML = '<span class="orbit-gps-pulse"></span><span class="orbit-gps-core"></span>';
      userMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([userCoords.lng, userCoords.lat])
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([userCoords.lng, userCoords.lat]);
    }

    syncUserAccuracyLayer(map, userCoords);
  }, [userCoords, onUserCoordsChange, syncUserAccuracyLayer]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const handleLocateMe = () => {
    if (!('geolocation' in navigator)) {
      setGpsStatus('error');
      setGpsError('Geolocation is not supported by your browser.');
      return;
    }

    if (userCoords && mapRef.current) {
      mapRef.current.flyTo({
        center: [userCoords.lng, userCoords.lat],
        zoom: 17.5,
        duration: 800,
      });
      if (watchIdRef.current !== null) return;
    }

    setGpsStatus('locating');
    setGpsError(null);

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }

    let centeredOnce = false;
    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const nextCoords: LiveUserCoords = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
          heading: position.coords.heading,
        };
        setUserCoords(nextCoords);
        setGpsStatus('active');
        setGpsError(null);

        if (!centeredOnce && mapRef.current) {
          centeredOnce = true;
          mapRef.current.flyTo({
            center: [nextCoords.lng, nextCoords.lat],
            zoom: 17.5,
            duration: 900,
          });
        }
      },
      (err) => {
        setGpsStatus('error');
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('Location permission denied. Enable GPS in browser settings.');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGpsError('Unable to determine your location right now.');
        } else {
          setGpsError('Location request timed out. Try again outdoors.');
        }
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
  };

  return (
    <div className="relative h-full w-full bg-[#0d1117]">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-left Map Controls */}
      <div className="absolute top-4 left-4 z-20 flex flex-wrap items-center gap-2 pointer-events-auto">
        <div className="glass-effect rounded-xl p-1 flex items-center gap-1 shadow-lg">
          <button
            type="button"
            onClick={() => setMapTheme('osm')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              mapTheme === 'osm' ? 'bg-blue-500 text-white' : 'text-white/70 hover:bg-white/10'
            }`}
          >
            OSM Street
          </button>
          <button
            type="button"
            onClick={() => setMapTheme('dark')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              mapTheme === 'dark' ? 'bg-blue-500 text-white' : 'text-white/70 hover:bg-white/10'
            }`}
          >
            Dark
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowShortcuts((v) => !v)}
          className={`glass-effect px-3 py-2 rounded-xl text-xs font-semibold shadow-lg transition-colors ${
            showShortcuts
              ? 'border-cyan-400/50 text-cyan-200 hover:bg-cyan-500/20'
              : 'text-white/70 hover:bg-white/10'
          }`}
        >
          Shortcuts {showShortcuts ? 'ON' : 'OFF'}
        </button>

        <button
          type="button"
          onClick={handleLocateMe}
          className={`glass-effect px-3 py-2 rounded-xl text-xs font-semibold shadow-lg flex items-center gap-2 transition-colors ${
            gpsStatus === 'active'
              ? 'border-blue-400/50 text-blue-200 hover:bg-blue-500/20'
              : 'text-white/85 hover:bg-white/10'
          }`}
          title="Center map on your live GPS location"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="3" strokeWidth={2} />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 2v3m0 14v3m10-10h-3M5 12H2"
            />
          </svg>
          <span>
            {gpsStatus === 'locating'
              ? 'Locating...'
              : gpsStatus === 'active' && userCoords
                ? `GPS ±${Math.round(userCoords.accuracy)}m`
                : 'Locate Me'}
          </span>
        </button>
      </div>

      {/* Drop Pin Mode Banner */}
      {isPickingLocation && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 glass-effect rounded-2xl px-4 py-2.5 border-blue-400/50 shadow-2xl flex items-center gap-3">
          <span className="text-xs font-semibold text-blue-200">
            Tap anywhere on the map to drop a pin for a missing place
          </span>
          <button
            type="button"
            onClick={onCancelPickLocation}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Real error banners */}
      {(gpsError || mapError) && (
        <div className="absolute top-16 left-4 z-20 max-w-sm glass-effect rounded-xl px-3.5 py-2.5 border-red-500/30 bg-red-950/60 text-xs text-red-200 shadow-lg">
          {gpsError || mapError}
        </div>
      )}
    </div>
  );
};
