import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import toast, { Toaster } from 'react-hot-toast';
import { Landing } from './pages/Landing';
import { Profile } from './pages/Profile';
import { EventPreview } from './pages/EventPreview';
import { Login } from './components/auth/Login';
import { Sidebar } from './components/Sidebar';
import { Map } from './components/Map';
import { PlaceDetails } from './components/PlaceDetails';
import { AddPlaceModal } from './components/AddPlaceModal';
import { DwellPromptCard } from './components/DwellPromptCard';
import { NavigationPanel } from './components/NavigationPanel';
import { VenueCompassModal } from './components/VenueCompassModal';
import { useAutoMapper, type LiveUserCoords } from './hooks/useAutoMapper';
import {
  clearStoredToken,
  computeRoute,
  extractApiError,
  getCampuses,
  getCurrentUser,
  getLiveFriends,
  getLiveWebSocketUrl,
  getLocations,
  getMyLiveShares,
  getShortcuts,
  getStoredToken,
  pingLiveShare,
  recordLocationVisit,
  stopAllLiveShares,
  verifyToken,
  type Campus,
  type CommunityShortcut,
  type EventRoom,
  type LiveShareSession,
  type Location,
  type OrbitRouteResponse,
} from './services/api';

const ProtectedRoute = ({ children }: { children: ReactNode }) => {
  const [status, setStatus] = useState<'checking' | 'authenticated' | 'unauthenticated'>(() =>
    getStoredToken() ? 'checking' : 'unauthenticated'
  );

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;

    let cancelled = false;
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

const MainView = () => {
  const [activeTab, setActiveTab] = useState<'explore' | 'social'>('explore');
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<Location | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState('');
  const [locations, setLocations] = useState<Location[]>([]);
  const [shortcuts, setShortcuts] = useState<CommunityShortcut[]>([]);
  const [campus, setCampus] = useState<Campus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Live GPS & Auto-Map
  const [userCoords, setUserCoords] = useState<LiveUserCoords | null>(null);
  const [autoMapEnabled, setAutoMapEnabled] = useState(false);

  // Drop-Pin / Add Place
  const [isPickingLocation, setIsPickingLocation] = useState(false);
  const [addPlaceCoords, setAddPlaceCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Native Routing & Active Navigation
  const [navTarget, setNavTarget] = useState<{
    name: string;
    lat: number;
    lng: number;
    locationId?: number;
  } | null>(null);
  const [navMode, setNavMode] = useState<'shortcut' | 'paved'>('shortcut');
  const [avoidDark, setAvoidDark] = useState(false);
  const [activeRoute, setActiveRoute] = useState<OrbitRouteResponse | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  // Social, Event Rooms & Live Venue Radar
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
    setError(null);
    try {
      const data = await getLocations({ search: searchQuery, type: selectedType });
      setLocations(data);
      setSelectedPlace((prev) => {
        if (!prev) return null;
        return data.find((item) => item.id === prev.id) ?? prev;
      });
    } catch (err) {
      setError(extractApiError(err, 'Unable to load local places from the backend.'));
      setLocations([]);
    } finally {
      setLoading(false);
    }
  }, [searchQuery, selectedType]);

  const fetchShortcuts = useCallback(async () => {
    try {
      const data = await getShortcuts(campus?.id);
      setShortcuts(data);
    } catch {
      // Optional overlay
    }
  }, [campus?.id]);

  const refreshLiveState = useCallback(async () => {
    try {
      const [friends, mine] = await Promise.all([getLiveFriends(), getMyLiveShares()]);
      setLiveFriends(friends);
      setActiveMyShares(mine.filter((s) => s.is_currently_live));
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  // Auto-Map hook
  const {
    dwellCandidate,
    clearDwellCandidate,
    dismissDwellPrompt,
    traceDistanceM,
    savingTrace,
    flushTrace,
  } = useAutoMapper(autoMapEnabled, userCoords, campus?.id, fetchShortcuts);

  // Initial load: user, campus zone, shortcuts, live shares
  useEffect(() => {
    let cancelled = false;
    getCurrentUser()
      .then((u) => {
        if (!cancelled) setCurrentUserId(u.user.id);
      })
      .catch(() => {});

    getCampuses()
      .then((campuses) => {
        if (!cancelled && campuses.length > 0) {
          setCampus(campuses[0]);
        }
      })
      .catch(() => {});

    void refreshLiveState();
    return () => {
      cancelled = true;
    };
  }, [refreshLiveState]);

  useEffect(() => {
    void fetchShortcuts();
  }, [fetchShortcuts]);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      void fetchLocations();
    }, 250);
    return () => clearTimeout(timeoutId);
  }, [fetchLocations]);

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
  }, [currentUserId, refreshLiveState]);

  // Broadcast live coordinates whenever user has an active live share session
  const isSharingLive = activeMyShares.some((s) => s.is_currently_live);
  useEffect(() => {
    if (!isSharingLive || !userCoords) return;
    const now = Date.now();
    if (now - lastPingAtRef.current < 4000) return;
    lastPingAtRef.current = now;

    pingLiveShare({
      latitude: userCoords.lat,
      longitude: userCoords.lng,
      accuracy: userCoords.accuracy,
      heading: userCoords.heading,
      micro_zone: microZone.trim() || undefined,
    }).catch(() => {});
  }, [isSharingLive, userCoords, microZone]);

  // Keep the latest GPS fix in a ref so routing doesn't re-run (and hit OSRM) on every fix.
  const userCoordsRef = useRef<LiveUserCoords | null>(null);
  useEffect(() => {
    userCoordsRef.current = userCoords;
  }, [userCoords]);

  const runRouteCalculation = useCallback(async () => {
    if (!navTarget) return;
    const origin = userCoordsRef.current;
    if (!origin) {
      setActiveRoute(null);
      setRouteError('Turn on location (Locate Me) so Orbit can route from where you are.');
      return;
    }

    setRouteLoading(true);
    setRouteError(null);
    try {
      const result = await computeRoute({
        origin: { lat: origin.lat, lng: origin.lng },
        destination: { lat: navTarget.lat, lng: navTarget.lng },
        mode: navMode,
        avoid_dark: avoidDark,
        destination_name: navTarget.name,
      });
      setActiveRoute(result);
    } catch (err) {
      setRouteError(extractApiError(err, 'Could not calculate route.'));
    } finally {
      setRouteLoading(false);
    }
  }, [navTarget, navMode, avoidDark]);

  useEffect(() => {
    if (navTarget) {
      void runRouteCalculation();
    } else {
      setActiveRoute(null);
    }
  }, [navTarget, runRouteCalculation]);

  const handleStartPlaceNavigation = (place: Location) => {
    setNavTarget({
      name: place.name,
      lat: place.latitude,
      lng: place.longitude,
      locationId: place.id,
    });
  };

  const handleRouteToEvent = (ev: EventRoom) => {
    setSelectedEvent(ev);
    setFocusTarget({ lat: ev.latitude, lng: ev.longitude, zoom: 17, ts: Date.now() });
    setNavTarget({
      name: `${ev.title} (${ev.venue_name})`,
      lat: ev.latitude,
      lng: ev.longitude,
      locationId: ev.location ?? undefined,
    });
  };

  const handleRouteToFriend = (sess: LiveShareSession) => {
    if (sess.last_latitude === null || sess.last_longitude === null) return;
    setNavTarget({
      name: sess.user_info.name,
      lat: sess.last_latitude,
      lng: sess.last_longitude,
    });
  };

  const handleArrived = async () => {
    if (navTarget?.locationId) {
      try {
        await recordLocationVisit(navTarget.locationId);
        void fetchLocations();
      } catch {
        // Non-blocking
      }
    }
    toast.success(`Arrived at ${navTarget?.name || 'destination'}!`);
    setNavTarget(null);
    setActiveRoute(null);
  };

  const handleGlobalGhostStop = async () => {
    try {
      await stopAllLiveShares();
      toast.success('Ghost Mode ON — stopped all live location sharing.');
      await refreshLiveState();
    } catch (err) {
      toast.error(extractApiError(err, 'Could not stop live sharing.'));
    }
  };

  const handleToggleAutoMap = () => {
    if (!autoMapEnabled) {
      toast.success('Auto-Map Mode ON — tap "Locate Me" to detect unmapped spots & shortcuts.');
    }
    setAutoMapEnabled((v) => !v);
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden overflow-x-hidden bg-[#0d1117] relative">
      {/* Global Live Sharing Kill Switch Banner */}
      {isSharingLive && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 glass-effect border-emerald-400/50 bg-emerald-950/80 px-4 py-2 rounded-full shadow-2xl flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-200">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            Sharing Live Location
          </span>
          <button
            type="button"
            onClick={() => void handleGlobalGhostStop()}
            className="px-2.5 py-0.5 rounded-full bg-red-500/80 hover:bg-red-500 text-[11px] font-bold text-white"
          >
            Stop (Ghost Mode)
          </button>
        </div>
      )}

      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        currentUserId={currentUserId}
        campus={campus}
        locations={locations}
        selectedPlace={selectedPlace}
        loading={loading}
        error={error}
        onRetry={fetchLocations}
        onPlaceSelect={setSelectedPlace}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        selectedType={selectedType}
        setSelectedType={setSelectedType}
        isPickingLocation={isPickingLocation}
        onTogglePickLocation={() => setIsPickingLocation((v) => !v)}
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
        onSelectEvent={(ev) => {
          setSelectedEvent(ev);
          if (ev) {
            setFocusTarget({ lat: ev.latitude, lng: ev.longitude, zoom: 17.5, ts: Date.now() });
          }
        }}
        onRouteToEvent={handleRouteToEvent}
        onOpenCompass={setCompassFriend}
        onFocusFriend={(sess) => {
          if (sess.last_latitude !== null && sess.last_longitude !== null) {
            setFocusTarget({
              lat: sess.last_latitude,
              lng: sess.last_longitude,
              zoom: 18.5,
              ts: Date.now(),
            });
          }
        }}
      />

      <main className="flex-1 relative">
        <Map
          campus={campus}
          locations={locations}
          shortcuts={shortcuts}
          selectedPlace={selectedPlace}
          onPlaceSelect={setSelectedPlace}
          activeRoute={activeRoute}
          liveFriends={liveFriends}
          selectedEvent={selectedEvent}
          onFriendSelect={setCompassFriend}
          isPickingLocation={isPickingLocation}
          onMapPickLocation={(coords) => {
            setIsPickingLocation(false);
            setAddPlaceCoords(coords);
          }}
          onCancelPickLocation={() => setIsPickingLocation(false)}
          onUserCoordsChange={setUserCoords}
          focusTarget={focusTarget}
        />
      </main>

      {selectedPlace && (
        <PlaceDetails
          place={selectedPlace}
          onClose={() => setSelectedPlace(null)}
          onPlaceUpdated={() => void fetchLocations()}
          onStartNavigation={handleStartPlaceNavigation}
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
          avoidDark={avoidDark}
          userCoords={userCoords}
          onChangeMode={setNavMode}
          onToggleAvoidDark={setAvoidDark}
          onRecalculate={() => void runRouteCalculation()}
          onArrived={() => void handleArrived()}
          onClose={() => {
            setNavTarget(null);
            setActiveRoute(null);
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
          onRouteToFriend={handleRouteToFriend}
          onFocusOnMap={(sess) => {
            if (sess.last_latitude !== null && sess.last_longitude !== null) {
              setFocusTarget({
                lat: sess.last_latitude,
                lng: sess.last_longitude,
                zoom: 19,
                ts: Date.now(),
              });
            }
          }}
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
          <Route path="/login" element={<Login />} />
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
              <ProtectedRoute>
                <Profile />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </>
  );
}

export default App;
