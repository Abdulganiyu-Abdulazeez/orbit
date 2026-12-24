import React, { useEffect, useRef } from 'react';
import type { LiveUserCoords } from '../hooks/useAutoMapper';
import type { OrbitRouteResponse } from '../services/api';
import { TRAFFIC_ENABLED } from '../services/liveServices';
import { formatDistance, formatDuration, haversineMeters } from '../utils/geo';
import { PillTabs } from './PillTabs';
import type { RouteProgress } from '../utils/route';

export type NavMode = 'shortcut' | 'paved' | 'drive';

const MODES: Array<{ value: NavMode; label: string }> = [
  { value: 'shortcut', label: 'Shortcuts' },
  { value: 'paved', label: 'Main paths' },
  { value: 'drive', label: 'Drive' },
];

interface NavigationPanelProps {
  destinationName: string;
  destinationCoords: { lat: number; lng: number };
  route: OrbitRouteResponse | null;
  loading: boolean;
  error: string | null;
  mode: NavMode;
  /** Without any checked shortcuts, walking has only one kind of route. */
  hasShortcuts: boolean;
  /** How far along the route the person is, when their position is good enough to tell. */
  progress: RouteProgress | null;
  /** Seconds since the last known position, or null while it is live. */
  lastSeenS: number | null;
  /** The start point is the browser's rough guess, so times and turns may be wrong. */
  roughStart: boolean;
  userCoords: LiveUserCoords | null;
  onChangeMode: (mode: NavMode) => void;
  onRecalculate: () => void;
  onArrived: () => void;
  onClose: () => void;
}

export const NavigationPanel: React.FC<NavigationPanelProps> = ({
  destinationName,
  destinationCoords,
  route,
  loading,
  error,
  mode,
  hasShortcuts,
  progress,
  lastSeenS,
  roughStart,
  userCoords,
  onChangeMode,
  onRecalculate,
  onArrived,
  onClose,
}) => {
  const metersLeft = progress?.remainingM ?? route?.distance_meters ?? 0;
  const secondsLeft = progress?.remainingSeconds ?? route?.duration_seconds ?? 0;
  const straightM = userCoords
    ? haversineMeters(userCoords.lat, userCoords.lng, destinationCoords.lat, destinationCoords.lng)
    : null;
  const modes = hasShortcuts ? MODES : MODES.filter((m) => m.value !== 'paved');
  const nextStep = progress ? progress.nextStep : -1;

  // Keep the step that comes next in view
  const stepsRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (nextStep > 0) {
      stepsRef.current?.children[nextStep]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [nextStep]);

  return (
    <div className="side-dock dock-enter !z-[22] glass-effect !bg-[#141a18] !bg-none flex flex-col">
      <div className="p-4 border-b border-white/10 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-white/55">Directions to</p>
          <h3 className="panel-title truncate">{destinationName}</h3>
          {route && !route.is_estimate && (
            <p className="mt-1 text-xs text-white/75 tabular-nums">
              <span className="font-medium text-accent">
                {formatDuration(secondsLeft)} {route.mode === 'drive' ? 'drive' : 'walk'}
              </span>{' '}
              {formatDistance(metersLeft)} to go
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 glass-card rounded-lg flex items-center justify-center hover:bg-white/10 shrink-0"
          aria-label="Stop navigation"
        >
          ✕
        </button>
      </div>

      {/* Mode & Night-Safe Controls */}
      <div className="px-4 py-3 border-b border-white/10 space-y-2.5">
        <PillTabs
          label="How to get there"
          options={modes.map((m) =>
            !hasShortcuts && m.value === 'shortcut' ? { ...m, label: 'Walk' } : m,
          )}
          value={mode}
          onChange={onChangeMode}
        />

        {mode === 'drive' ? (
          <p className="text-xs text-white/75">
            {route?.mode === 'drive' && route.traffic_delay_seconds !== undefined
              ? route.traffic_delay_seconds >= 60
                ? `Includes ${formatDuration(route.traffic_delay_seconds)} of hold-up right now`
                : 'No hold-up on this route right now'
              : TRAFFIC_ENABLED
                ? 'Checking live traffic'
                : 'Usual driving time, without live traffic.'}
          </p>
        ) : null}
      </div>

      <div className="p-4 overflow-y-auto thin-scroll flex-1 space-y-3">
        {roughStart && route && (
          <p className="text-xs leading-relaxed text-[#ffd59a]">
            This starts from a rough guess of where you are. Set your position on the map for
            correct directions.
          </p>
        )}
        {lastSeenS !== null && (
          <p className="text-xs leading-relaxed text-[#ffd59a]" role="status">
            No signal for {lastSeenS} s, so progress is paused. Move into the open.
          </p>
        )}
        {error && !loading && route && (
          <p className="text-xs leading-relaxed text-[#ffd59a]">
            Could not update the route, so this is the last one Orbit found.
          </p>
        )}
        {loading ? (
          <div className="text-xs text-white/60 text-center py-6 animate-pulse">
            Finding the best route…
          </div>
        ) : error && !route ? (
          <div className="glass-card rounded-xl p-3 border-red-500/30 bg-red-500/10 space-y-2">
            <p className="text-xs text-red-200">{error}</p>
            <button
              type="button"
              onClick={onRecalculate}
              className="px-3 py-1.5 rounded-lg bg-red-500/20 text-xs font-semibold"
            >
              Try again
            </button>
          </div>
        ) : route?.is_estimate ? (
          <div className="rounded-2xl bg-white/[0.07] p-3.5 text-[13px] leading-relaxed">
            <p>No walking path found right now.</p>
            <p className="text-white/70 mt-1">
              The dotted line only shows the direction
              {straightM !== null && `, ${formatDistance(straightM)} in a straight line`}. It is not
              a path you can follow. Orbit keeps trying as you move.
            </p>
          </div>
        ) : route ? (
          <>
            {route.used_shortcuts.length > 0 && (
              <div className="rounded-xl bg-accent/15 border border-accent/30 p-2.5 space-y-1">
                <p className="text-[11.5px] font-medium text-accent">
                  Using {route.used_shortcuts.length} Community Shortcut
                  {route.used_shortcuts.length > 1 ? 's' : ''}
                </p>
                {route.used_shortcuts.map((sc) => (
                  <p key={sc.id} className="text-[11.5px] text-white/80">
                    • {sc.name} ({formatDistance(sc.distance_meters)})
                  </p>
                ))}
              </div>
            )}

            <ol ref={stepsRef} className="space-y-2">
              {route.steps.map((step, idx) => (
                <li
                  key={`${idx}-${step.instruction}`}
                  aria-current={idx === nextStep ? 'step' : undefined}
                  className={`rounded-xl p-3 text-xs flex items-start gap-2.5 transition-opacity ${
                    idx < nextStep ? 'opacity-40' : ''
                  } ${idx === nextStep ? 'outline outline-1 outline-accent/70' : ''} ${
                    step.is_shortcut ? 'bg-accent/10 border border-accent/25' : 'glass-card'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[11.5px] font-medium shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-white/90 leading-snug">{step.instruction}</p>
                    {idx === nextStep && progress && (
                      <p className="text-accent mt-1">In {formatDistance(progress.nextStepM)}</p>
                    )}
                    {idx !== nextStep && step.distance_meters > 0 && (
                      <p className="text-[11.5px] text-white/50 mt-1">
                        {formatDistance(step.distance_meters)} •{' '}
                        {formatDuration(step.duration_seconds)}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </>
        ) : null}
      </div>

      <div className="p-3.5 border-t border-white/10 flex items-center gap-2">
        <button
          type="button"
          onClick={onRecalculate}
          className="px-3 py-2 glass-card rounded-xl text-xs font-semibold hover:bg-white/10"
        >
          Recalculate
        </button>
        <button
          type="button"
          onClick={onArrived}
          className="flex-1 py-2 bg-white text-black hover:bg-white/85 rounded-xl text-xs font-medium transition-colors"
        >
          I&apos;ve arrived
        </button>
      </div>
    </div>
  );
};
