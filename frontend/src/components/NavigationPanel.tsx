import React from 'react';
import type { LiveUserCoords } from '../hooks/useAutoMapper';
import type { OrbitRouteResponse } from '../services/api';
import { formatDistance, formatDuration, haversineMeters } from '../utils/geo';

interface NavigationPanelProps {
  destinationName: string;
  destinationCoords: { lat: number; lng: number };
  route: OrbitRouteResponse | null;
  loading: boolean;
  error: string | null;
  mode: 'shortcut' | 'paved';
  avoidDark: boolean;
  userCoords: LiveUserCoords | null;
  onChangeMode: (mode: 'shortcut' | 'paved') => void;
  onToggleAvoidDark: (val: boolean) => void;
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
  avoidDark,
  userCoords,
  onChangeMode,
  onToggleAvoidDark,
  onRecalculate,
  onArrived,
  onClose,
}) => {
  const liveRemainingM = userCoords
    ? haversineMeters(
        userCoords.lat,
        userCoords.lng,
        destinationCoords.lat,
        destinationCoords.lng
      )
    : null;

  return (
    <div className="fixed bottom-0 left-0 w-full md:absolute md:top-6 md:right-14 md:left-auto md:w-96 md:bottom-auto max-h-[65vh] md:max-h-[calc(100vh-48px)] glass-effect rounded-t-[28px] md:rounded-2xl flex flex-col overflow-hidden z-[36] shadow-2xl border-blue-500/30">
      <div className="p-4 border-b border-white/10 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-widest text-blue-300">
            Orbit Native Navigation
          </p>
          <h3 className="text-base font-bold truncate mt-0.5">{destinationName}</h3>
          {route && (
            <div className="flex items-center gap-2 mt-1 text-xs text-white/75">
              <span className="font-bold text-emerald-300">
                {formatDuration(route.duration_seconds)} walk
              </span>
              <span>•</span>
              <span>{formatDistance(route.distance_meters)}</span>
              {liveRemainingM !== null && (
                <>
                  <span>•</span>
                  <span className="text-blue-300">{formatDistance(liveRemainingM)} straight</span>
                </>
              )}
            </div>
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
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onChangeMode('shortcut')}
            className={`py-1.5 px-2.5 rounded-xl text-xs font-semibold transition-colors ${
              mode === 'shortcut'
                ? 'bg-blue-500 text-white'
                : 'glass-card text-white/70 hover:bg-white/10'
            }`}
          >
            Fastest Shortcut
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('paved')}
            className={`py-1.5 px-2.5 rounded-xl text-xs font-semibold transition-colors ${
              mode === 'paved'
                ? 'bg-blue-500 text-white'
                : 'glass-card text-white/70 hover:bg-white/10'
            }`}
          >
            Main Paved Roads
          </button>
        </div>

        <label className="flex items-center justify-between text-xs text-white/75 cursor-pointer">
          <span>Night-Safe Mode (Well-lit paths only)</span>
          <input
            type="checkbox"
            checked={avoidDark}
            onChange={(e) => onToggleAvoidDark(e.target.checked)}
            className="accent-blue-500 w-4 h-4"
          />
        </label>
      </div>

      <div className="p-4 overflow-y-auto flex-1 space-y-3">
        {loading ? (
          <div className="text-xs text-white/60 text-center py-6 animate-pulse">
            Calculating localized Orbit route...
          </div>
        ) : error ? (
          <div className="glass-card rounded-xl p-3 border-red-500/30 bg-red-500/10 space-y-2">
            <p className="text-xs text-red-200">{error}</p>
            <button
              type="button"
              onClick={onRecalculate}
              className="px-3 py-1.5 rounded-lg bg-red-500/20 text-xs font-semibold"
            >
              Retry Route
            </button>
          </div>
        ) : route ? (
          <>
            {route.used_shortcuts.length > 0 && (
              <div className="rounded-xl bg-cyan-500/15 border border-cyan-400/30 p-2.5 space-y-1">
                <p className="text-[11px] font-bold text-cyan-200">
                  Using {route.used_shortcuts.length} Community Shortcut
                  {route.used_shortcuts.length > 1 ? 's' : ''}
                </p>
                {route.used_shortcuts.map((sc) => (
                  <p key={sc.id} className="text-[11px] text-white/80">
                    • {sc.name} ({formatDistance(sc.distance_meters)})
                  </p>
                ))}
              </div>
            )}

            <ol className="space-y-2">
              {route.steps.map((step, idx) => (
                <li
                  key={`${idx}-${step.instruction}`}
                  className={`rounded-xl p-3 text-xs flex items-start gap-2.5 ${
                    step.is_shortcut
                      ? 'bg-cyan-500/10 border border-cyan-400/25'
                      : 'glass-card'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[10px] font-bold shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-white/90 leading-snug">{step.instruction}</p>
                    {step.distance_meters > 0 && (
                      <p className="text-[10px] text-white/50 mt-1">
                        {formatDistance(step.distance_meters)} • {formatDuration(step.duration_seconds)}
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
          className="flex-1 py-2 bg-emerald-500 hover:bg-emerald-600 rounded-xl text-xs font-bold transition-colors"
        >
          I&apos;ve Arrived
        </button>
      </div>
    </div>
  );
};
