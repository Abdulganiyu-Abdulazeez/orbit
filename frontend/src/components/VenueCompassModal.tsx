import React from 'react';
import type { LiveUserCoords } from '../hooks/useAutoMapper';
import type { LiveShareSession } from '../services/api';
import { bearingDegrees, formatDistance, haversineMeters, relativeDirectionLabel } from '../utils/geo';

interface VenueCompassModalProps {
  friendSession: LiveShareSession;
  userCoords: LiveUserCoords | null;
  onRouteToFriend: (session: LiveShareSession) => void;
  onFocusOnMap: (session: LiveShareSession) => void;
  onClose: () => void;
}

export const VenueCompassModal: React.FC<VenueCompassModalProps> = ({
  friendSession,
  userCoords,
  onRouteToFriend,
  onFocusOnMap,
  onClose,
}) => {
  const hasFriendCoords =
    friendSession.last_latitude !== null && friendSession.last_longitude !== null;

  const distanceM =
    hasFriendCoords && userCoords
      ? haversineMeters(
          userCoords.lat,
          userCoords.lng,
          friendSession.last_latitude!,
          friendSession.last_longitude!
        )
      : null;

  const bearing =
    hasFriendCoords && userCoords
      ? bearingDegrees(
          userCoords.lat,
          userCoords.lng,
          friendSession.last_latitude!,
          friendSession.last_longitude!
        )
      : null;

  const arrowRotation =
    bearing !== null
      ? userCoords?.heading !== null && userCoords?.heading !== undefined
        ? (bearing - userCoords.heading + 360) % 360
        : bearing
      : 0;

  const directionText =
    bearing !== null ? relativeDirectionLabel(bearing, userCoords?.heading ?? null) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
      <div className="glass-effect w-full max-w-sm rounded-3xl p-6 space-y-5 shadow-2xl border-emerald-400/30 text-center">
        <div className="flex items-start justify-between gap-2 text-left">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">
              Live Venue Compass
            </p>
            <h2 className="text-lg font-bold mt-0.5">{friendSession.user_info.name}</h2>
            <p className="text-xs text-white/50">@{friendSession.user_info.username}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 glass-card rounded-lg flex items-center justify-center hover:bg-white/10"
            aria-label="Close venue compass"
          >
            ✕
          </button>
        </div>

        {friendSession.micro_zone && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-xs font-semibold text-emerald-200">
            <span>📍</span>
            <span>{friendSession.micro_zone}</span>
          </div>
        )}

        <div className="flex flex-col items-center justify-center py-4 space-y-3">
          <div className="relative w-36 h-36 rounded-full border-2 border-emerald-400/35 bg-emerald-500/10 flex items-center justify-center">
            <div
              className="transition-transform duration-300"
              style={{ transform: `rotate(${arrowRotation}deg)` }}
            >
              <svg className="w-16 h-16 text-emerald-400" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2L19 21L12 17L5 21L12 2Z" />
              </svg>
            </div>
          </div>

          {distanceM !== null ? (
            <div>
              <p className="text-3xl font-extrabold text-white">{formatDistance(distanceM)}</p>
              <p className="text-xs font-semibold text-emerald-300 mt-1">{directionText}</p>
            </div>
          ) : (
            <p className="text-xs text-white/60 max-w-xs">
              Enable your live GPS (&ldquo;Locate Me&rdquo;) to see exact distance and compass
              direction to {friendSession.user_info.name}.
            </p>
          )}

          <p className="text-[11px] text-white/45">
            {friendSession.last_accuracy
              ? `GPS accuracy ±${Math.round(friendSession.last_accuracy)}m`
              : 'Live coordinates active'}
            {friendSession.last_updated_at
              ? ` • Updated ${new Date(friendSession.last_updated_at).toLocaleTimeString()}`
              : ''}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              onFocusOnMap(friendSession);
              onClose();
            }}
            className="py-2.5 glass-card hover:bg-white/10 rounded-xl text-xs font-semibold"
          >
            View on Map
          </button>
          <button
            type="button"
            disabled={!hasFriendCoords}
            onClick={() => {
              onRouteToFriend(friendSession);
              onClose();
            }}
            className="py-2.5 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 rounded-xl text-xs font-bold"
          >
            Walk to Friend
          </button>
        </div>
      </div>
    </div>
  );
};
