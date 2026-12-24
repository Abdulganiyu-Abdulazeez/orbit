import React, { useState } from 'react';
import {
  TRAFFIC_ENABLED,
  connectTomTom,
  type TrafficReading,
  type Weather,
} from '../services/liveServices';
import { useCountUp } from '../hooks/useCountUp';
import { formatDuration } from '../utils/geo';
import { Icon, type IconName } from './Icon';

export type TrafficState =
  | { kind: 'loading' }
  | { kind: 'reading'; reading: TrafficReading }
  | { kind: 'none' }
  | { kind: 'error'; message: string };

const TICKS = 45;

function describe(reading: TrafficReading): { label: string; color: string } {
  if (reading.roadClosed) return { label: 'Road closed', color: '#f4483f' };
  if (reading.flow >= 0.85) return { label: 'Moving freely', color: '#d6f26b' };
  if (reading.flow >= 0.6) return { label: 'Slowing down', color: '#ffc05c' };
  if (reading.flow >= 0.35) return { label: 'Heavy traffic', color: '#ff8a4c' };
  return { label: 'Hold-up', color: '#f4483f' };
}

const Gauge: React.FC<{ value: number | null; color: string; label: string }> = ({
  value,
  color,
  label,
}) => {
  const shown = useCountUp(value === null ? 0 : value * 100);
  return (
    <div className="relative w-[164px] h-[104px] shrink-0">
      <svg viewBox="0 0 164 104" className="w-full h-full" aria-hidden="true">
        {Array.from({ length: TICKS }, (_, i) => {
          const angle = Math.PI * (1.1 - (1.2 * i) / (TICKS - 1));
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const on = value !== null && i / (TICKS - 1) <= value;
          return (
            <line
              key={i}
              x1={82 + cos * 62}
              y1={82 - sin * 62}
              x2={82 + cos * 78}
              y2={82 - sin * 78}
              stroke={on ? color : 'rgba(255,255,255,0.16)'}
              strokeWidth={2}
              style={{ transition: 'stroke 260ms linear', transitionDelay: `${i * 16}ms` }}
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <div className="absolute inset-x-0 bottom-2 text-center">
        <p className="text-[34px] leading-none font-light tracking-tight">
          {value === null ? '–' : `${Math.round(shown)}%`}
        </p>
        <p className="text-[11px] mt-1.5" style={{ color: value === null ? undefined : color }}>
          {label}
        </p>
      </div>
    </div>
  );
};

const Row: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div>
    <p className="text-[11px] text-white/55">{label}</p>
    <p className="text-[17px] font-light leading-tight">{value}</p>
  </div>
);

const WeatherStat: React.FC<{ icon: IconName; value: string; label: string }> = ({
  icon,
  value,
  label,
}) => (
  <div className="flex items-start gap-2 min-w-0">
    <Icon name={icon} className="w-4 h-4 mt-0.5 text-white/60 shrink-0" />
    <div className="min-w-0">
      <p className="text-[13px] leading-tight whitespace-nowrap">{value}</p>
      <p className="text-[10.5px] text-white/50">{label}</p>
    </div>
  </div>
);

const ConnectTraffic: React.FC = () => {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await connectTomTom(key);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not connect.');
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="mt-3">
      <label htmlFor="tomtom-key" className="block text-[13px] text-white/75">
        Paste your TomTom key to see hold-ups and road speeds.
      </label>
      <div className="flex gap-2 mt-2.5">
        <input
          id="tomtom-key"
          type="password"
          autoComplete="off"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="TomTom key"
          className="flex-1 min-w-0 h-[34px] glass-input rounded-full px-3.5 text-[13px]"
        />
        <button
          type="submit"
          disabled={busy || !key.trim()}
          className="btn-solid disabled:opacity-40"
        >
          {busy ? 'Checking…' : 'Connect'}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs leading-relaxed text-[#ffb4ae] mt-2">
          {error}
        </p>
      )}
    </form>
  );
};

export const TrafficPanel: React.FC<{ traffic: TrafficState; weather: Weather | null }> = ({
  traffic,
  weather,
}) => {
  const reading = traffic.kind === 'reading' ? traffic.reading : null;
  const state = reading ? describe(reading) : null;

  // Visitors cannot connect traffic themselves, so without it this is just the weather
  const weatherOnly = !TRAFFIC_ENABLED && !import.meta.env.DEV;
  if (weatherOnly && !weather) return null;

  return (
    <section className="glass-effect rounded-[22px] p-4" aria-labelledby="traffic-title">
      <h2 id="traffic-title" className="panel-title">
        {weatherOnly ? 'Weather now' : 'Live traffic'}
      </h2>
      {!weatherOnly && (
        <p className="text-xs text-white/55">
          {TRAFFIC_ENABLED ? 'Main road nearest the map centre' : 'Not connected yet'}
        </p>
      )}

      {TRAFFIC_ENABLED ? (
        <div className="flex items-end gap-3 mt-2">
          <Gauge
            value={reading ? reading.flow : null}
            color={state?.color ?? '#ffffff'}
            label={
              state?.label ??
              (traffic.kind === 'loading'
                ? 'Checking…'
                : traffic.kind === 'none'
                  ? 'No data here'
                  : 'Unavailable')
            }
          />
          <div className="space-y-2 pb-1">
            <Row label="Now" value={reading ? `${Math.round(reading.currentSpeed)} km/h` : '–'} />
            <Row
              label="Usual"
              value={reading ? `${Math.round(reading.freeFlowSpeed)} km/h` : '–'}
            />
            <Row
              label="Delay"
              value={
                reading
                  ? reading.delaySeconds < 30
                    ? 'None'
                    : formatDuration(reading.delaySeconds)
                  : '–'
              }
            />
          </div>
        </div>
      ) : (
        !weatherOnly && <ConnectTraffic />
      )}
      {traffic.kind === 'error' && TRAFFIC_ENABLED && (
        <p className="text-xs text-[#ffb4ae] mt-2">{traffic.message}</p>
      )}

      {weather && (
        <div className="inset-tile flex justify-between gap-2 px-3 py-2.5 mt-3.5">
          <WeatherStat icon="wind" value={`${Math.round(weather.windKmh)} km/h`} label="Wind" />
          <WeatherStat
            icon="thermometer"
            value={`${Math.round(weather.temperature)}°C`}
            label={weather.description}
          />
          {weather.visibilityKm !== null && (
            <WeatherStat
              icon="eye"
              value={`${weather.visibilityKm.toFixed(weather.visibilityKm < 10 ? 1 : 0)} km`}
              label="Visibility"
            />
          )}
        </div>
      )}
    </section>
  );
};
