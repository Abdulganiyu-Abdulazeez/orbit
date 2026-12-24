import React from 'react';
import type { CommunityShortcut, Location, LocationType } from '../services/api';
import { useCountUp } from '../hooks/useCountUp';
import { formatDistance } from '../utils/geo';
import { PLACE_TYPES } from '../utils/placeTypes';

interface CampusPanelProps {
  places: Location[];
  shortcuts: CommunityShortcut[];
  selectedType: string;
  onSelectType: (type: string) => void;
}

const TICKS = 40;

const Count: React.FC<{ value: number }> = ({ value }) => <>{Math.round(useCountUp(value))}</>;

export const CampusPanel: React.FC<CampusPanelProps> = ({
  places,
  shortcuts,
  selectedType,
  onSelectType,
}) => {
  const counts = new Map<LocationType, number>();
  places.forEach((p) => counts.set(p.type, (counts.get(p.type) ?? 0) + 1));
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const verified = places.filter((p) => p.is_verified).length;
  const share = places.length > 0 ? verified / places.length : 0;
  const shortcutMeters = shortcuts.reduce((sum, s) => sum + s.distance_meters, 0);

  if (places.length === 0) return null;

  return (
    <section className="glass-effect rounded-[22px] p-4" aria-labelledby="campus-title">
      <div className="flex items-baseline gap-3">
        <h2 id="campus-title" className="panel-title">
          On campus
        </h2>
        <span className="text-xs text-white/55">{places.length} places</span>
      </div>

      <div className="grid grid-cols-2 gap-2 mt-3">
        {top.map(([type, count]) => {
          const active = selectedType === type;
          return (
            <button
              key={type}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectType(active ? '' : type)}
              className={`inset-tile text-left px-3 py-2.5 transition-colors hover:bg-white/10 ${
                active ? 'outline outline-1 outline-white/50' : ''
              }`}
            >
              <span className="flex items-center gap-1.5 text-xs text-white/75">
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ background: PLACE_TYPES[type].color }}
                />
                {PLACE_TYPES[type].plural}
              </span>
              <span className="block text-[26px] font-light leading-none mt-2 tabular-nums">
                <Count value={count} />
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3.5">
        <div className="flex justify-between text-xs">
          <span className="text-white/60">Checked by students</span>
          <span>
            {verified} of {places.length}
          </span>
        </div>
        <div className="flex gap-[3px] mt-2" aria-hidden="true">
          {Array.from({ length: TICKS }, (_, i) => (
            <span
              key={i}
              className={`h-3.5 flex-1 rounded-[1px] ${
                i < Math.round(share * TICKS) ? 'bg-white/90' : 'bg-white/15'
              }`}
            />
          ))}
        </div>
        {shortcuts.length > 0 && (
          <p className="text-[11px] text-white/50 mt-2">
            {shortcuts.length} walking shortcuts, {formatDistance(shortcutMeters)} in total
          </p>
        )}
      </div>
    </section>
  );
};
