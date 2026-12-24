import { useCallback, useEffect, useRef, useState } from 'react';
import type { LiveUserCoords } from './useAutoMapper';

const MANUAL_KEY = 'orbitManualLocation';

/** Above this the browser is guessing from Wi-Fi or the internet provider, not GPS. */
export const APPROXIMATE_ACCURACY_M = 150;

/** A fix this good is real GPS, so it takes over from a position set by hand. */
const TRUSTED_ACCURACY_M = 60;
/** A position set by hand says where someone was, so it does not outlive this. */
const MANUAL_LIFETIME_MS = 2 * 60 * 60 * 1000;
/** Fixes at least this good always move the dot. */
const GOOD_ENOUGH_M = 50;
/** Without news for this long, ask the device again instead of waiting. */
const ASK_AGAIN_MS = 15000;

export type LocationStatus = 'idle' | 'locating' | 'active' | 'error';

function readManual(): LiveUserCoords | null {
  try {
    const raw = localStorage.getItem(MANUAL_KEY);
    if (!raw) return null;
    const { lat, lng, at } = JSON.parse(raw) as { lat: unknown; lng: unknown; at: unknown };
    if (typeof lat !== 'number' || typeof lng !== 'number' || typeof at !== 'number') return null;
    if (Date.now() - at > MANUAL_LIFETIME_MS) return null;
    return { lat, lng, accuracy: 0, heading: null };
  } catch {
    return null;
  }
}

/**
 * Continuous device location, plus a position the user can set by hand. Computers have no GPS,
 * so the browser's guess can be kilometres off; the hand-set position wins until it is cleared.
 */
export function useLiveLocation() {
  const [gpsCoords, setGpsCoords] = useState<LiveUserCoords | null>(null);
  const [manualCoords, setManualCoords] = useState<LiveUserCoords | null>(readManual);
  const [status, setStatus] = useState<LocationStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const watchId = useRef<number | null>(null);
  const askAgain = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const [fixAt, setFixAt] = useState<number | null>(null);
  const lastFix = useRef<{ accuracy: number; at: number } | null>(null);

  const forgetManual = useCallback(() => {
    setManualCoords(null);
    try {
      localStorage.removeItem(MANUAL_KEY);
    } catch {
      // Nothing stored.
    }
  }, []);

  const start = useCallback(() => {
    if (watchId.current !== null) return;
    if (!('geolocation' in navigator)) {
      setStatus('error');
      setError('This browser cannot share your location.');
      return;
    }
    setStatus('locating');
    setError(null);
    const onFix = ({ coords }: GeolocationPosition) => {
      // Skip a sudden, much vaguer fix right after a good one so the dot does not jump.
      const last = lastFix.current;
      if (
        last &&
        coords.accuracy > GOOD_ENOUGH_M &&
        coords.accuracy > last.accuracy * 3 &&
        Date.now() - last.at < 20000
      ) {
        return;
      }
      lastFix.current = { accuracy: coords.accuracy, at: Date.now() };
      setFixAt(Date.now());
      setGpsCoords({
        lat: coords.latitude,
        lng: coords.longitude,
        accuracy: coords.accuracy,
        heading: coords.heading,
      });
      if (coords.accuracy <= TRUSTED_ACCURACY_M) forgetManual();
      setStatus('active');
      setError(null);
    };
    const onError = (err: GeolocationPositionError) => {
      // After a first fix, a timeout just means "no new position yet".
      if (err.code === err.TIMEOUT && lastFix.current) return;
      setStatus('error');
      if (err.code === err.PERMISSION_DENIED) {
        if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
        watchId.current = null;
        clearInterval(askAgain.current);
        setError('Location is blocked. Allow it from the icon beside the address bar.');
      } else {
        setError('Your device could not find its location. Set it on the map instead.');
      }
    };
    const options = { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 };
    watchId.current = navigator.geolocation.watchPosition(onFix, onError, options);
    askAgain.current = setInterval(() => {
      if (document.hidden || Date.now() - (lastFix.current?.at ?? 0) < ASK_AGAIN_MS) return;
      navigator.geolocation.getCurrentPosition(onFix, () => {}, options);
    }, ASK_AGAIN_MS);
  }, [forgetManual]);

  // Go live straight away when the user has already allowed location for this site.
  useEffect(() => {
    let cancelled = false;
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((p) => {
        if (!cancelled && p.state === 'granted') start();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
      clearInterval(askAgain.current);
    };
  }, [start]);

  const setManual = useCallback((point: { lat: number; lng: number }) => {
    setManualCoords({ ...point, accuracy: 0, heading: null });
    try {
      localStorage.setItem(MANUAL_KEY, JSON.stringify({ ...point, at: Date.now() }));
    } catch {
      // Private browsing: the position still works until the page closes.
    }
  }, []);

  const clearManual = useCallback(() => {
    forgetManual();
    start();
  }, [forgetManual, start]);

  return {
    /** Best position to show and route from. */
    coords: manualCoords ?? gpsCoords,
    /** Device position only: the one to share with friends or record walks from. */
    gpsCoords,
    isManual: manualCoords !== null,
    isApproximate:
      manualCoords === null && gpsCoords !== null && gpsCoords.accuracy > APPROXIMATE_ACCURACY_M,
    /** When the device last reported a position. */
    fixAt,
    status,
    error: manualCoords ? null : error,
    start,
    setManual,
    clearManual,
  };
}
