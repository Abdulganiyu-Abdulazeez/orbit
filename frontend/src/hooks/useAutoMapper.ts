import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
  createDwellDismissal,
  extractApiError,
  getDwellDismissals,
  getNearbyLocations,
  getPrivateZones,
  submitTrace,
  type DwellDismissal,
  type PrivateZone,
} from '../services/api';
import { haversineMeters } from '../utils/geo';

export interface LiveUserCoords {
  lat: number;
  lng: number;
  accuracy: number;
  heading: number | null;
}

export interface DwellCandidate {
  lat: number;
  lng: number;
  detectedAt: number;
}

const MAX_ACCURACY_M = 35;
const DWELL_RADIUS_M = 25;
const DWELL_THRESHOLD_MS = 3 * 60 * 1000; // 3 minutes at an unmapped spot
const MIN_TRACE_STEP_M = 8;

export function useAutoMapper(
  enabled: boolean,
  userCoords: LiveUserCoords | null,
  campusId: number | undefined,
  onShortcutUpdated: () => void
) {
  const [privateZones, setPrivateZones] = useState<PrivateZone[]>([]);
  const [dismissals, setDismissals] = useState<DwellDismissal[]>([]);
  const [dwellCandidate, setDwellCandidate] = useState<DwellCandidate | null>(null);
  const [tracePoints, setTracePoints] = useState<[number, number][]>([]);
  const [savingTrace, setSavingTrace] = useState(false);

  // Derived instead of updated inside a setState updater (updaters run twice under StrictMode).
  const traceDistanceM = useMemo(() => {
    let total = 0;
    for (let i = 1; i < tracePoints.length; i += 1) {
      const [lng1, lat1] = tracePoints[i - 1];
      const [lng2, lat2] = tracePoints[i];
      total += haversineMeters(lat1, lng1, lat2, lng2);
    }
    return total;
  }, [tracePoints]);

  const traceStartTimeRef = useRef<number | null>(null);
  const dwellAnchorRef = useRef<{ lat: number; lng: number; startedAt: number; checked: boolean } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    Promise.all([getPrivateZones().catch(() => []), getDwellDismissals().catch(() => [])]).then(
      ([zones, dism]) => {
        if (!cancelled) {
          setPrivateZones(zones);
          setDismissals(dism);
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const isInsideProtectedArea = useCallback(
    (lat: number, lng: number): boolean => {
      if (
        privateZones.some((z) => haversineMeters(lat, lng, z.latitude, z.longitude) <= z.radius_meters)
      ) {
        return true;
      }
      if (
        dismissals.some((d) => haversineMeters(lat, lng, d.latitude, d.longitude) <= d.radius_meters)
      ) {
        return true;
      }
      return false;
    },
    [privateZones, dismissals]
  );

  // Process incoming GPS coordinates when Auto-Map Mode is ON
  useEffect(() => {
    if (!enabled || !userCoords) return;
    if (userCoords.accuracy > MAX_ACCURACY_M) return;

    const { lat, lng } = userCoords;
    if (isInsideProtectedArea(lat, lng)) {
      dwellAnchorRef.current = null;
      return;
    }

    // 1. Append to walking trace if moved >= MIN_TRACE_STEP_M
    setTracePoints((prev) => {
      if (prev.length === 0) {
        traceStartTimeRef.current = Date.now();
        return [[lng, lat]];
      }
      const last = prev[prev.length - 1];
      const stepDist = haversineMeters(last[1], last[0], lat, lng);
      if (stepDist >= MIN_TRACE_STEP_M) {
        return [...prev, [lng, lat]];
      }
      return prev;
    });

    // 2. Dwell / Stop Detection
    const anchor = dwellAnchorRef.current;
    if (!anchor) {
      dwellAnchorRef.current = { lat, lng, startedAt: Date.now(), checked: false };
      return;
    }

    const drift = haversineMeters(anchor.lat, anchor.lng, lat, lng);
    if (drift > DWELL_RADIUS_M) {
      dwellAnchorRef.current = { lat, lng, startedAt: Date.now(), checked: false };
      return;
    }

    if (!anchor.checked && Date.now() - anchor.startedAt >= DWELL_THRESHOLD_MS) {
      anchor.checked = true;
      getNearbyLocations(anchor.lat, anchor.lng, 30)
        .then((nearby) => {
          if (nearby.length === 0) {
            setDwellCandidate({ lat: anchor.lat, lng: anchor.lng, detectedAt: Date.now() });
          }
        })
        .catch(() => {
          // Ignore transient network errors during passive check
        });
    }
  }, [enabled, userCoords, isInsideProtectedArea]);

  const flushTrace = useCallback(async () => {
    if (tracePoints.length < 2 || traceDistanceM < 25) {
      toast.error('Walk at least 25 meters with Auto-Map active to record a path.');
      return;
    }
    setSavingTrace(true);
    try {
      const durationSec = traceStartTimeRef.current
        ? Math.round((Date.now() - traceStartTimeRef.current) / 1000)
        : 60;
      const res = await submitTrace({
        campus: campusId,
        coordinates: tracePoints,
        duration_seconds: durationSec,
      });
      if (res.promoted_shortcut) {
        toast.success(`New community shortcut unlocked: ${res.promoted_shortcut.name}`);
        onShortcutUpdated();
      } else if (res.matched_shortcut) {
        toast.success(`Confirmed popular shortcut: ${res.matched_shortcut.name}`);
        onShortcutUpdated();
      } else if (res.stored) {
        toast.success('Anonymized walking path saved to improve local shortcuts.');
      } else {
        toast(res.reason || 'Path fell inside private buffer and was not uploaded.');
      }
      setTracePoints([]);
      traceStartTimeRef.current = null;
    } catch (err) {
      toast.error(extractApiError(err, 'Could not upload walking trace.'));
    } finally {
      setSavingTrace(false);
    }
  }, [tracePoints, traceDistanceM, campusId, onShortcutUpdated]);

  const dismissDwellPrompt = useCallback(
    async (markPrivate: boolean) => {
      if (!dwellCandidate) return;
      const target = dwellCandidate;
      setDwellCandidate(null);
      if (markPrivate) {
        try {
          const created = await createDwellDismissal({
            latitude: target.lat,
            longitude: target.lng,
            radius_meters: 35,
            reason: 'private',
          });
          setDismissals((prev) => [created, ...prev]);
          toast.success('Marked spot as private — Orbit will not prompt here again.');
        } catch (err) {
          toast.error(extractApiError(err, 'Failed to save dismissal.'));
        }
      }
    },
    [dwellCandidate]
  );

  return {
    dwellCandidate,
    clearDwellCandidate: () => setDwellCandidate(null),
    dismissDwellPrompt,
    tracePoints,
    traceDistanceM,
    savingTrace,
    flushTrace,
  };
}
