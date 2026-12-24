import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import toast, { Toaster } from 'react-hot-toast';
import { Landing } from './pages/Landing';
import { Profile } from './pages/Profile';
import { EventPreview } from './pages/EventPreview';
import { Login } from './components/auth/Login';
import { Sidebar } from './components/Sidebar';
import { Map, type PickMode } from './components/Map';
import { SearchBox } from './components/SearchBox';
import { TopBar } from './components/TopBar';
import { TrafficPanel, type TrafficState } from './components/TrafficPanel';
import { CampusPanel } from './components/CampusPanel';
import { EventTimeline } from './components/EventTimeline';
import { PlaceDetails } from './components/PlaceDetails';
import { ArrivalCard } from './components/ArrivalCard';
import type { PickedSpot } from './components/SocialPanel';
import { AddPlaceModal } from './components/AddPlaceModal';
import { DwellPromptCard } from './components/DwellPromptCard';
import { NavigationPanel, type NavMode } from './components/NavigationPanel';
import { VenueCompassModal } from './components/VenueCompassModal';
import { useAutoMapper, type LiveUserCoords } from './hooks/useAutoMapper';
import { useLiveLocation } from './hooks/useLiveLocation';
import { savedAt, useSavedPlaces } from './hooks/useSavedPlaces';
import { useStoredToggle } from './hooks/useStoredToggle';
import { useWakeLock } from './hooks/useWakeLock';
import { haversineMeters } from './utils/geo';
import { matchOrbitPlace } from './utils/mapPlaces';
import { routeProgress } from './utils/route';
import {
  TRAFFIC_ENABLED,
  computeDriveRoute,
  computeWalkRoute,
  getTrafficNear,
  getWeather,
  type LatLng,
  type MapSearchResult,
  type Weather,
} from './services/liveServices';
import {
  AUTH_BYPASS,
  GUEST_MODE,
  checkBackend,
  clearStoredToken,
  computeRoute,
  extractApiError,
  getCampuses,
  getCurrentUser,
  getEvents,
  getLiveFriends,
  getLiveWebSocketUrl,
  getLocations,
  getMyLiveShares,
  getShortcuts,
  getStoredToken,
  pingLiveShare,
  recordLocationVisit,
  startDevSession,
  stopAllLiveShares,
  verifyToken,
  type Campus,
  type CommunityShortcut,
  type EventRoom,
  type LiveShareSession,
  type Location,
  type OrbitRouteResponse,
  type SavedPlace,
} from './services/api';

const ProtectedRoute = ({ children }: { children: ReactNode }) => {
  const [status, setStatus] = useState<'checking' | 'authenticated' | 'unauthenticated'>(() =>
    GUEST_MODE ? 'authenticated' : getStoredToken() || AUTH_BYPASS ? 'checking' : 'unauthenticated',
  );

  useEffect(() => {
    if (GUEST_MODE) return;
    const token = getStoredToken();
    let cancelled = false;

    if (AUTH_BYPASS) {
      // Open the page even if the backend is down, so the UI can still be designed.
      const session = token
        ? verifyToken(token).then(() => undefined)
        : Promise.reject(new Error('No stored session'));
      session
        .catch(() => {
          clearStoredToken();
          return startDevSession();
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setStatus('authenticated');
        });
      return () => {
        cancelled = true;
      };
    }

    if (!token) return;

    verifyToken(token)
      .then((res) => {
        if (!cancelled) {
          if (res.valid) {
            setStatus('authenticated');
          } else {
            clearStoredToken();
            setStatus('unauthenticated');
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearStoredToken();
          setStatus('unauthenticated');
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (status === 'checking') {
    return (
      <div className="h-screen w-screen bg-[#0d1117] text-white flex items-center justify-center">
        <div className="text-sm text-white/60">Verifying session...</div>
      </div>
    );
  }

  return status === 'authenticated' ? <>{children}</> : <Navigate to="/login" replace />;
};

/** Centre of the UNILAG Akoka campus, the area Orbit opens on. */
const UNILAG: LatLng = { lat: 6.5162, lng: 3.3936 };
const HEALTH_RETRY_MS = 5000;
/** Arriving is only noticed by itself from a fix this good, this close, after being further off. */
const ARRIVAL_ACCURACY_M = 50;
const ARRIVAL_DISTANCE_M = 30;
const ARRIVAL_ARM_DISTANCE_M = 60;
/** A big building's middle can be this far from its door, where the path ends. */
const ARRIVAL_BUILDING_M = 60;
const ARRIVAL_PATH_END_M = 12;

/** Orbit asks for a new fix every 15 s, so this long without one means the signal is gone. */
const SIGNAL_LOST_S = 35;

const OFF_ROUTE_M = 25;
const ROUGH_START_M = 40;
const MAX_REROUTE_ACCURACY_M = 100;
const REROUTE_GAP_MS = 10000;
const RETRY_ESTIMATE_MS = 30000;

const MainView = () => {
  const [activeTab, setActiveTab] = useState<'explore' | 'social'>('explore');
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<Location | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [searchPin, setSearchPin] = useState<MapSearchResult | null>(null);
  const [selectedType, setSelectedType] = useState('');
  const [locations, setLocations] = useState<Location[]>([]);
  // Every place, whichever kind is picked. Used for the campus totals.
  const [allPlaces, setAllPlaces] = useState<Location[]>([]);
  const [shortcuts, setShortcuts] = useState<CommunityShortcut[]>([]);
  const [events, setEvents] = useState<EventRoom[]>([]);
  const [campus, setCampus] = useState<Campus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Orbit server connection. reloadKey changes when it comes back, which reloads everything.
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const { saved, save, rename, remove } = useSavedPlaces(reloadKey);
  const [placePins, setPlacePins] = useStoredToggle('orbitPlacePins', true);
  const [savedPins, setSavedPins] = useStoredToggle('orbitSavedPins', true);
  const [arrivedAt, setArrivedAt] = useState<(LatLng & { name: string }) | null>(null);

  // Live location, weather and traffic
  const location = useLiveLocation();
  const { coords: userCoords, gpsCoords } = location;
  // Distances from a guess that is kilometres off would be wrong, so leave them out
  const measuredCoords = location.isApproximate ? null : userCoords;
  // 'asked': the person pressed the location button, so show the note even with panels hidden
  const [locationNote, setLocationNote] = useState<'auto' | 'asked' | 'hidden'>('auto');
  const [mapCenter, setMapCenter] = useState<LatLng | null>(null);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [traffic, setTraffic] = useState<TrafficState>({ kind: 'loading' });
  const [now, setNow] = useState(() => Date.now());

  const [autoMapEnabled, setAutoMapEnabled] = useState(false);
  const [pickMode, setPickMode] = useState<PickMode>(null);
  const [addPlaceCoords, setAddPlaceCoords] = useState<LatLng | null>(null);
  const [panelsOpen, setPanelsOpen] = useStoredToggle('orbitPanels', window.innerWidth >= 1024);
  // The right side can also be out by itself, for directions or details over a bare map
  const [dockOpen, setDockOpen] = useState(panelsOpen);
  const showPanels = (open: boolean) => {
    setPanelsOpen(open);
    setDockOpen(open);
  };
  const [eventsOpen, setEventsOpen] = useState(() => !GUEST_MODE && window.innerHeight >= 860);

  // Directions
  const [navTarget, setNavTarget] = useState<{
    name: string;
    lat: number;
    lng: number;
    locationId?: number;
  } | null>(null);
  const [navMode, setNavMode] = useState<NavMode>('shortcut');
  const [activeRoute, setActiveRoute] = useState<OrbitRouteResponse | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  // Friends, event rooms and venue radar
  const [liveFriends, setLiveFriends] = useState<LiveShareSession[]>([]);
  const [activeMyShares, setActiveMyShares] = useState<LiveShareSession[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<EventRoom | null>(null);
  const [microZone, setMicroZone] = useState('');
  const [compassFriend, setCompassFriend] = useState<LiveShareSession | null>(null);
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    ts: number;
  } | null>(null);

  const lastPingAtRef = useRef<number>(0);

  const fetchLocations = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getLocations({ type: selectedType });
      setLocations(data);
      if (!selectedType) setAllPlaces(data);
      setSelectedPlace((prev) =>
        // Keep the position the card is pointing at
        prev
          ? {
              ...(data.find((item) => item.id === prev.id) ?? prev),
              latitude: prev.latitude,
              longitude: prev.longitude,
            }
          : null,
      );
      setError(null);
      setServerOnline(true);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load places from the Orbit server.'));
      setLocations([]);
      setServerOnline(await checkBackend());
    } finally {
      setLoading(false);
    }
  }, [selectedType]);

  const fetchShortcuts = useCallback(async () => {
    try {
      setShortcuts(await getShortcuts(campus?.id));
    } catch {
      // Optional overlay
    }
  }, [campus?.id]);

  const refreshLiveState = useCallback(async () => {
    try {
      const [friends, mine, rooms] = await Promise.all([
        getLiveFriends(),
        getMyLiveShares(),
        getEvents(),
      ]);
      setLiveFriends(friends);
      setActiveMyShares(mine.filter((s) => s.is_currently_live));
      setEvents(rooms);
    } catch {
      // Friends' positions are only live while the server answers, so say so when it does not
      setServerOnline(await checkBackend());
    }
  }, []);

  // Walks are only recorded from the real device position, never from one set by hand
  const {
    dwellCandidate,
    clearDwellCandidate,
    dismissDwellPrompt,
    traceDistanceM,
    savingTrace,
    flushTrace,
  } = useAutoMapper(autoMapEnabled, gpsCoords, campus?.id, fetchShortcuts);

  // While the server is down, keep checking and reload everything as soon as it answers
  useEffect(() => {
    if (serverOnline !== false || GUEST_MODE) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      if (!(await checkBackend()) || cancelled) return;
      if (AUTH_BYPASS && !getStoredToken()) await startDevSession().catch(() => {});
      if (cancelled) return;
      setServerOnline(true);
      setReloadKey((k) => k + 1);
    }, HEALTH_RETRY_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [serverOnline]);

  useEffect(() => {
    let cancelled = false;
    getCurrentUser()
      .then((u) => {
        if (!cancelled) setCurrentUserId(u.user.id);
      })
      .catch(() => {});
    getCampuses()
      .then((campuses) => {
        if (!cancelled && campuses.length > 0) setCampus(campuses[0]);
      })
      .catch(() => {});
    void refreshLiveState();
    return () => {
      cancelled = true;
    };
  }, [refreshLiveState, reloadKey]);

  useEffect(() => {
    void fetchShortcuts();
  }, [fetchShortcuts, reloadKey]);

  useEffect(() => {
    const timeoutId = setTimeout(() => void fetchLocations(), 250);
    return () => clearTimeout(timeoutId);
  }, [fetchLocations, reloadKey]);

  // Coming back to the tab fetches places again, so corrections never wait for a manual refresh
  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden) void fetchLocations();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [fetchLocations]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const mapCenterRef = useRef<LatLng>(UNILAG);
  const handleCenterChange = useCallback((center: LatLng) => {
    mapCenterRef.current = center;
    setMapCenter(center);
  }, []);
  const getCenter = useCallback(() => mapCenterRef.current, []);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      getWeather(UNILAG)
        .then((w) => {
          if (!cancelled) setWeather(w);
        })
        .catch(() => {});
    void load();
    const timer = setInterval(load, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  // Live speed on the main road nearest the map centre: after each move, then every two minutes
  useEffect(() => {
    if (!TRAFFIC_ENABLED || !mapCenter) return;
    const controller = new AbortController();
    const load = () => {
      if (document.hidden) return;
      getTrafficNear(mapCenter, controller.signal)
        .then((reading) => setTraffic(reading ? { kind: 'reading', reading } : { kind: 'none' }))
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setTraffic({
            kind: 'error',
            message: err instanceof Error ? err.message : 'Traffic is unavailable.',
          });
        });
    };
    const first = setTimeout(load, 1500);
    const timer = setInterval(load, 120000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      controller.abort();
    };
  }, [mapCenter]);

  // Real-time WebSocket stream + 15s polling fallback for live friends
  useEffect(() => {
    const pollTimer = setInterval(() => {
      void refreshLiveState();
    }, 15000);

    const wsUrl = getLiveWebSocketUrl();
    if (!wsUrl) {
      return () => clearInterval(pollTimer);
    }

    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl);
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            event?: string;
            session?: LiveShareSession;
            session_id?: number;
          };
          if (msg.event === 'location_update' && msg.session) {
            const incoming = msg.session;
            if (incoming.user !== currentUserId) {
              setLiveFriends((prev) => {
                const idx = prev.findIndex((s) => s.id === incoming.id);
                if (idx >= 0) {
                  const next = [...prev];
                  next[idx] = incoming;
                  return next;
                }
                return [incoming, ...prev];
              });
            }
          } else if (msg.event === 'share_stopped' && msg.session_id) {
            setLiveFriends((prev) => prev.filter((s) => s.id !== msg.session_id));
          }
        } catch {
          // Ignore malformed WS payloads
        }
      };
    } catch {
      // Fallback to HTTP polling when WSGI server is used without ASGI
    }

    return () => {
      clearInterval(pollTimer);
      ws?.close();
    };
  }, [currentUserId, refreshLiveState, reloadKey]);

  // Friends only ever receive the real device position, never one set by hand
  const isSharingLive = activeMyShares.some((s) => s.is_currently_live);
  useEffect(() => {
    if (!isSharingLive || !gpsCoords) return;
    const sentAt = Date.now();
    if (sentAt - lastPingAtRef.current < 4000) return;
    lastPingAtRef.current = sentAt;

    pingLiveShare({
      latitude: gpsCoords.lat,
      longitude: gpsCoords.lng,
      accuracy: gpsCoords.accuracy,
      heading: gpsCoords.heading,
      micro_zone: microZone.trim() || undefined,
    }).catch(() => {});
  }, [isSharingLive, gpsCoords, microZone]);

  // Keep the latest fix in a ref so routing doesn't re-run on every fix.
  const userCoordsRef = useRef<LiveUserCoords | null>(null);
  useEffect(() => {
    userCoordsRef.current = userCoords;
  }, [userCoords]);
  const hasLocation = userCoords !== null;

  /** Where the current route was worked out from, to know when it needs working out again. */
  const routedFromRef = useRef({ at: 0, accuracy: 0, gapM: 0, off: 0 });
  // Answers that belong to an earlier trip or mode are dropped
  const tripRef = useRef(0);
  const runRouteCalculation = useCallback(
    async (quiet = false) => {
      if (!navTarget) return;
      const origin = userCoordsRef.current;
      if (!origin) {
        setActiveRoute(null);
        setRouteError('Orbit needs your location first. Use the location button on the map.');
        return;
      }

      if (!quiet) setRouteLoading(true);
      routedFromRef.current = { at: Date.now(), accuracy: origin.accuracy, gapM: 0, off: 0 };
      const trip = tripRef.current;
      const from = { lat: origin.lat, lng: origin.lng };
      const to = { lat: navTarget.lat, lng: navTarget.lng };
      try {
        const result =
          navMode === 'drive'
            ? await computeDriveRoute(from, to)
            : GUEST_MODE
              ? await computeWalkRoute(from, to)
              : await computeRoute({
                  origin: from,
                  destination: to,
                  mode: navMode,
                  destination_name: navTarget.name,
                });
        if (tripRef.current !== trip) return;
        setActiveRoute(result);
        setRouteError(null);
        const start = result.geometry.coordinates[0];
        // Paths often begin some way from a building, which is not the same as being off the route
        if (start) {
          routedFromRef.current.gapM = haversineMeters(from.lat, from.lng, start[1], start[0]);
        }
      } catch (err) {
        // A route already on screen stays there: it is still better than nothing
        if (quiet || tripRef.current !== trip) return;
        setRouteError(
          navMode === 'drive' || GUEST_MODE
            ? 'Could not find a route. Check your connection and try again.'
            : extractApiError(err, 'Could not work out a route.'),
        );
      } finally {
        if (tripRef.current === trip) setRouteLoading(false);
      }
    },
    [navTarget, navMode],
  );

  useEffect(() => {
    tripRef.current += 1;
    setActiveRoute(null);
    setRouteError(null);
    setRouteLoading(false);
    if (navTarget) void runRouteCalculation();
  }, [navTarget, runRouteCalculation, hasLocation]);

  // Keep the route true while the person moves: work it out again after leaving the line, once a
  // rough first position turns into a good one, or when no real path could be found before
  useEffect(() => {
    if (!navTarget || !activeRoute || !userCoords || userCoords.accuracy > MAX_REROUTE_ACCURACY_M) {
      return;
    }
    const from = routedFromRef.current;
    const progress = routeProgress(activeRoute, userCoords);
    const allowed = OFF_ROUTE_M + from.gapM + userCoords.accuracy;
    from.off = progress && progress.offM > allowed ? from.off + 1 : 0;
    const age = Date.now() - from.at;
    const better = from.accuracy > ROUGH_START_M && userCoords.accuracy < from.accuracy / 2;
    if (
      (age > REROUTE_GAP_MS && (from.off >= 2 || better)) ||
      (age > RETRY_ESTIMATE_MS && activeRoute.is_estimate)
    ) {
      void runRouteCalculation(true);
    }
  }, [navTarget, activeRoute, userCoords, runRouteCalculation]);

  useWakeLock(navTarget !== null);

  // Traffic changes, so refresh the driving time while a trip is open
  useEffect(() => {
    if (!navTarget || navMode !== 'drive' || !TRAFFIC_ENABLED) return;
    const timer = setInterval(() => {
      if (!document.hidden) void runRouteCalculation(true);
    }, 120000);
    return () => clearInterval(timer);
  }, [navTarget, navMode, runRouteCalculation]);

  const handlePlaceSelect = useCallback((place: Location | null) => {
    setSelectedPlace(place);
    setSearchPin(null);
    setDetailsOpen(false);
  }, []);

  const handleSavedSelect = useCallback((place: SavedPlace) => {
    setSelectedPlace(null);
    setDetailsOpen(false);
    setSearchPin({
      id: `saved-${place.id}`,
      name: place.name,
      detail: place.detail,
      lat: place.latitude,
      lng: place.longitude,
    });
  }, []);

  // The map already names the campus, so only places students added need a pin of their own
  const addedPlaces = useMemo(() => locations.filter((p) => p.created_by !== null), [locations]);

  const handleMapPlace = useCallback(
    (result: MapSearchResult) => {
      setDetailsOpen(false);
      const known = matchOrbitPlace(result, allPlaces);
      // Always the map's own position, so the card points at what was tapped
      setSelectedPlace(known && { ...known, latitude: result.lat, longitude: result.lng });
      setSearchPin(known ? null : result);
    },
    [allPlaces],
  );

  // What is open on the map right now, for pinning an event to it
  const pickedSpot = useMemo<PickedSpot | null>(() => {
    if (selectedPlace) {
      const { id, name, latitude, longitude } = selectedPlace;
      return { locationId: id, name, lat: latitude, lng: longitude };
    }
    return searchPin
      ? { locationId: null, name: searchPin.name, lat: searchPin.lat, lng: searchPin.lng }
      : null;
  }, [selectedPlace, searchPin]);

  const arrivalArmedRef = useRef(false);
  const handleNavigate = useCallback(
    (target: { name: string; lat: number; lng: number; locationId?: number }) => {
      location.start();
      setNavTarget(target);
      setArrivedAt(null);
      arrivalArmedRef.current = false;
      setDockOpen(true);
      // Too far to walk: open on driving
      const from = userCoordsRef.current;
      const far = from && haversineMeters(from.lat, from.lng, target.lat, target.lng) > 4000;
      setNavMode(far ? 'drive' : 'shortcut');
      setSelectedPlace(null);
      setSearchPin(null);
      setDetailsOpen(false);
    },
    [location],
  );

  // Clicking the bare map clears what is on top of it: first an open card, then the panels.
  // Directions stay, because people click and drag the map while following them.
  const handleBackgroundClick = () => {
    if (selectedPlace || searchPin) {
      handlePlaceSelect(null);
      setDockOpen(panelsOpen);
    } else if (!navTarget && (panelsOpen || dockOpen)) {
      showPanels(false);
    }
  };

  const handlePick = useCallback(
    (point: LatLng) => {
      if (pickMode === 'me') location.setManual(point);
      if (pickMode === 'place') setAddPlaceCoords(point);
      setPickMode(null);
    },
    [pickMode, location],
  );

  const showEvent = (ev: EventRoom) => {
    setSelectedEvent(ev);
    setFocusTarget({ lat: ev.latitude, lng: ev.longitude, zoom: 17.5, ts: Date.now() });
  };

  const focusFriend = (sess: LiveShareSession, zoom: number) => {
    if (sess.last_latitude === null || sess.last_longitude === null) return;
    setFocusTarget({ lat: sess.last_latitude, lng: sess.last_longitude, zoom, ts: Date.now() });
  };

  const handleArrived = useCallback(async () => {
    if (!navTarget) return;
    const { name, lat, lng, locationId } = navTarget;
    setNavTarget(null);
    setDockOpen(panelsOpen);
    if (savedAt(saved, lat, lng)) toast.success(`You've arrived at ${name}`);
    else setArrivedAt({ name, lat, lng });
    if (locationId) {
      try {
        await recordLocationVisit(locationId);
        void fetchLocations();
      } catch {
        // Non-blocking
      }
    }
  }, [navTarget, panelsOpen, saved, fetchLocations]);

  useEffect(() => {
    if (!navTarget || !gpsCoords || gpsCoords.accuracy > ARRIVAL_ACCURACY_M) return;
    const left = haversineMeters(gpsCoords.lat, gpsCoords.lng, navTarget.lat, navTarget.lng);
    const progress =
      activeRoute && !activeRoute.is_estimate ? routeProgress(activeRoute, gpsCoords) : null;
    const pathDone =
      progress !== null &&
      progress.remainingM < ARRIVAL_PATH_END_M &&
      progress.offM < ARRIVAL_DISTANCE_M &&
      left < ARRIVAL_BUILDING_M;
    if (left > ARRIVAL_ARM_DISTANCE_M) arrivalArmedRef.current = true;
    else if (arrivalArmedRef.current && (left < ARRIVAL_DISTANCE_M || pathDone)) {
      void handleArrived();
    }
  }, [navTarget, gpsCoords, activeRoute, handleArrived]);

  const handleGlobalGhostStop = async () => {
    try {
      await stopAllLiveShares();
      toast.success('You are no longer sharing your location.');
      await refreshLiveState();
    } catch (err) {
      toast.error(extractApiError(err, 'Could not stop live sharing.'));
    }
  };

  const handleToggleAutoMap = () => {
    if (!autoMapEnabled) location.start();
    setAutoMapEnabled((v) => !v);
  };

  // Seconds since the last fix, once that is long enough to mean the signal is gone
  const quietS = location.fixAt === null ? 0 : Math.round((now - location.fixAt) / 1000);
  const lastSeenS = !location.isManual && quietS > SIGNAL_LOST_S ? quietS : null;

  const accuracyText =
    gpsCoords &&
    (gpsCoords.accuracy >= 1000
      ? `${(gpsCoords.accuracy / 1000).toFixed(gpsCoords.accuracy < 10000 ? 1 : 0)} km`
      : `${Math.round(gpsCoords.accuracy)} m`);
  const showLocationNote =
    !pickMode &&
    (locationNote === 'asked' || (locationNote === 'auto' && panelsOpen)) &&
    // The place card opens in the same spot, and directions carry their own warning
    !selectedPlace &&
    !searchPin &&
    !activeRoute &&
    !arrivedAt &&
    (location.isApproximate || location.error !== null);

  return (
    <div
      className={`map-layout relative h-dvh w-full overflow-hidden bg-[#0d1211] ${eventsOpen && panelsOpen ? 'map-dock-raised' : ''}`}
      data-left={panelsOpen ? 'open' : 'closed'}
      data-right={dockOpen ? 'open' : 'closed'}
    >
      <Map
        campus={campus}
        addedPlaces={addedPlaces}
        showPlaces={placePins}
        onMapPlace={handleMapPlace}
        saved={saved}
        showSaved={savedPins}
        onSavedSelect={handleSavedSelect}
        onSavePlace={save}
        shortcuts={shortcuts}
        selectedPlace={selectedPlace}
        onPlaceSelect={handlePlaceSelect}
        onOpenDetails={() => {
          setDetailsOpen(true);
          setDockOpen(true);
        }}
        leftOpen={panelsOpen}
        rightOpen={dockOpen}
        searchPin={searchPin}
        onClearSearchPin={() => setSearchPin(null)}
        onNavigate={handleNavigate}
        activeRoute={activeRoute}
        routeKey={navTarget ? `${navTarget.lat},${navTarget.lng},${navMode}` : ''}
        liveFriends={liveFriends}
        selectedEvent={selectedEvent}
        onFriendSelect={setCompassFriend}
        pickMode={pickMode}
        onPickModeChange={setPickMode}
        onPick={handlePick}
        userCoords={userCoords}
        measuredCoords={measuredCoords}
        isManualLocation={location.isManual}
        lastSeenS={lastSeenS}
        locationStatus={location.status}
        onLocate={() => {
          location.start();
          setLocationNote('asked');
        }}
        onBackgroundClick={handleBackgroundClick}
        focusTarget={focusTarget}
        onCenterChange={handleCenterChange}
        eventsOpen={eventsOpen}
        onToggleEvents={() => setEventsOpen((v) => !v)}
      />

      <TopBar
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          setDetailsOpen(false);
          showPanels(true);
        }}
        panelsOpen={panelsOpen || dockOpen}
        onTogglePanels={() => showPanels(!(panelsOpen || dockOpen))}
        search={
          <SearchBox
            getCenter={getCenter}
            saved={saved}
            onSelectSaved={handleSavedSelect}
            onSelectPlace={handlePlaceSelect}
            onSelectResult={(result) => {
              setSelectedPlace(null);
              setSearchPin(result);
            }}
          />
        }
        liveFriendCount={liveFriends.length}
        areaName="Akoka"
        weather={weather}
        serverOnline={serverOnline}
      />

      {/* Left column */}
      <div
        id="left-panel"
        inert={!panelsOpen}
        className="left-dock absolute z-10 left-5 top-[84px] bottom-5 w-[308px] hidden lg:flex flex-col gap-3 overflow-y-auto no-scrollbar"
      >
        <div className="on-map px-1 pb-1 shrink-0">
          <h1 className="text-[42px] leading-none font-light tracking-[-0.035em]">UNILAG</h1>
          <p className="flex items-center gap-2 text-[13px] text-white/75 on-map-soft mt-3 tabular-nums">
            {!GUEST_MODE && (
              <span
                className={`w-2 h-2 rounded-full ${serverOnline ? 'bg-[#8fc01f]' : 'bg-[#f4483f]'}`}
              />
            )}
            {GUEST_MODE
              ? 'Akoka campus'
              : serverOnline
                ? `${allPlaces.length} places, ${liveFriends.length} ${liveFriends.length === 1 ? 'friend' : 'friends'} live`
                : 'Map only'}
            <span className="opacity-70">{new Date(now).toLocaleTimeString()}</span>
          </p>
        </div>
        <div className="shrink-0">
          <TrafficPanel traffic={traffic} weather={weather} />
        </div>
        {!GUEST_MODE && (
          <div className="shrink-0">
            <CampusPanel
              places={allPlaces}
              shortcuts={shortcuts}
              selectedType={selectedType}
              onSelectType={setSelectedType}
            />
          </div>
        )}
      </div>

      {eventsOpen && panelsOpen && (
        <div className="events-dock">
          <EventTimeline
            events={events}
            now={now}
            selectedEvent={selectedEvent}
            onSelect={showEvent}
            onCreate={() => {
              setActiveTab('social');
              showPanels(true);
            }}
          />
        </div>
      )}

      <Sidebar
        open={dockOpen}
        activeTab={activeTab}
        currentUserId={currentUserId}
        locations={locations}
        allPlaces={allPlaces}
        saved={saved}
        onSavedSelect={handleSavedSelect}
        onRenameSaved={rename}
        onRemoveSaved={remove}
        placePinsShown={placePins}
        onTogglePlacePins={() => setPlacePins(!placePins)}
        savedPinsShown={savedPins}
        onToggleSavedPins={() => setSavedPins(!savedPins)}
        selectedPlace={selectedPlace}
        pickedSpot={pickedSpot}
        loading={loading}
        error={error}
        onRetry={() => void fetchLocations()}
        onPlaceSelect={handlePlaceSelect}
        selectedType={selectedType}
        setSelectedType={setSelectedType}
        userCoords={measuredCoords}
        autoMapEnabled={autoMapEnabled}
        onToggleAutoMap={handleToggleAutoMap}
        traceDistanceM={traceDistanceM}
        savingTrace={savingTrace}
        onSaveTrace={() => void flushTrace()}
        liveFriends={liveFriends}
        activeMyShares={activeMyShares}
        microZone={microZone}
        onChangeMicroZone={setMicroZone}
        onRefreshLive={() => void refreshLiveState()}
        selectedEvent={selectedEvent}
        onSelectEvent={(ev) => (ev ? showEvent(ev) : setSelectedEvent(null))}
        onRouteToEvent={(ev) => {
          showEvent(ev);
          handleNavigate({
            name: `${ev.title} (${ev.venue_name})`,
            lat: ev.latitude,
            lng: ev.longitude,
            locationId: ev.location ?? undefined,
          });
        }}
        onOpenCompass={setCompassFriend}
        onFocusFriend={(sess) => focusFriend(sess, 18.5)}
      />

      {/* Location notices */}
      {showLocationNote && (
        <div className="map-notice glass-effect !whitespace-normal w-[min(430px,calc(100%-32px))] rounded-[20px] p-4 text-[13px]">
          <p className="leading-relaxed">
            {location.error ??
              `This is only a rough guess: your device says you are within ${accuracyText} of the blue ring. Computers have no GPS, so set your position by hand or open Orbit on your phone.`}
          </p>
          <div className="flex gap-2 mt-3">
            <button type="button" className="btn-solid" onClick={() => setPickMode('me')}>
              Set where I am
            </button>
            <button type="button" className="btn-quiet" onClick={() => setLocationNote('hidden')}>
              Dismiss
            </button>
          </div>
        </div>
      )}
      {location.isManual && !pickMode && panelsOpen && (
        <div className="map-notice glass-effect rounded-full pl-4 pr-1.5 py-1.5 flex items-center gap-2 text-xs">
          <span>You set your position</span>
          <button type="button" className="btn-quiet" onClick={() => setPickMode('me')}>
            Move
          </button>
          <button type="button" className="btn-quiet" onClick={location.clearManual}>
            Use live location
          </button>
        </div>
      )}

      {arrivedAt && !pickMode && (
        <ArrivalCard
          name={arrivedAt.name}
          onSave={(name) =>
            save({
              name,
              detail: name === arrivedAt.name ? '' : arrivedAt.name,
              latitude: arrivedAt.lat,
              longitude: arrivedAt.lng,
            })
          }
          onClose={() => setArrivedAt(null)}
        />
      )}

      {isSharingLive && (
        <div className="absolute z-30 top-[140px] left-1/2 -translate-x-1/2 glass-effect rounded-full pl-4 pr-1.5 py-1.5 flex items-center gap-3 text-xs">
          <span className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-accent" />
            Sharing your live location
          </span>
          <button type="button" onClick={() => void handleGlobalGhostStop()} className="btn-solid">
            Stop
          </button>
        </div>
      )}

      {selectedPlace && detailsOpen && (
        <PlaceDetails
          place={selectedPlace}
          onClose={() => {
            setDetailsOpen(false);
            setDockOpen(panelsOpen);
          }}
          onPlaceUpdated={() => void fetchLocations()}
          onStartNavigation={(place) =>
            handleNavigate({
              name: place.name,
              lat: place.latitude,
              lng: place.longitude,
              locationId: place.id,
            })
          }
        />
      )}

      {navTarget && (
        <NavigationPanel
          destinationName={navTarget.name}
          destinationCoords={{ lat: navTarget.lat, lng: navTarget.lng }}
          route={activeRoute}
          loading={routeLoading}
          error={routeError}
          mode={navMode}
          hasShortcuts={shortcuts.some((s) => s.is_verified)}
          progress={
            activeRoute && measuredCoords ? routeProgress(activeRoute, measuredCoords) : null
          }
          lastSeenS={lastSeenS}
          roughStart={location.isApproximate}
          userCoords={measuredCoords}
          onChangeMode={setNavMode}
          onRecalculate={() => void runRouteCalculation()}
          onArrived={() => void handleArrived()}
          onClose={() => {
            setNavTarget(null);
            setDockOpen(panelsOpen);
          }}
        />
      )}

      {addPlaceCoords && campus && (
        <AddPlaceModal
          campus={campus}
          initialCoords={addPlaceCoords}
          onClose={() => setAddPlaceCoords(null)}
          onCreated={(created) => {
            setAddPlaceCoords(null);
            void fetchLocations();
            setSelectedPlace(created);
          }}
          onSelectExisting={(existing) => {
            setSelectedPlace(existing);
            void fetchLocations();
          }}
        />
      )}

      {dwellCandidate && !addPlaceCoords && (
        <DwellPromptCard
          candidate={dwellCandidate}
          onNameSpot={() => {
            setAddPlaceCoords({ lat: dwellCandidate.lat, lng: dwellCandidate.lng });
            clearDwellCandidate();
          }}
          onMarkPrivate={() => void dismissDwellPrompt(true)}
          onDismiss={() => void dismissDwellPrompt(false)}
        />
      )}

      {compassFriend && (
        <VenueCompassModal
          friendSession={compassFriend}
          userCoords={userCoords}
          onRouteToFriend={(sess) => {
            if (sess.last_latitude === null || sess.last_longitude === null) return;
            handleNavigate({
              name: sess.user_info.name,
              lat: sess.last_latitude,
              lng: sess.last_longitude,
            });
          }}
          onFocusOnMap={(sess) => focusFriend(sess, 19)}
          onClose={() => setCompassFriend(null)}
        />
      )}
    </div>
  );
};

function App() {
  return (
    <>
      <Toaster
        position="top-center"
        toastOptions={{
          duration: 4000,
          style: {
            background: 'rgba(17, 25, 40, 0.95)',
            color: '#fff',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '12px',
            backdropFilter: 'blur(16px)',
          },
          success: {
            iconTheme: {
              primary: '#3b82f6',
              secondary: '#fff',
            },
          },
          error: {
            iconTheme: {
              primary: '#ef4444',
              secondary: '#fff',
            },
          },
        }}
      />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route
            path="/login"
            element={AUTH_BYPASS || GUEST_MODE ? <Navigate to="/map" replace /> : <Login />}
          />
          <Route path="/signup" element={<Navigate to="/login" replace />} />
          <Route path="/event/:inviteCode" element={<EventPreview />} />
          <Route
            path="/map"
            element={
              <ProtectedRoute>
                <MainView />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              GUEST_MODE ? (
                <Navigate to="/map" replace />
              ) : (
                <ProtectedRoute>
                  <Profile />
                </ProtectedRoute>
              )
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </>
  );
}

export default App;
