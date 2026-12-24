import React from 'react';
import type { EventRoom } from '../services/api';

interface EventTimelineProps {
  events: EventRoom[];
  now: number;
  selectedEvent: EventRoom | null;
  onSelect: (event: EventRoom) => void;
  onCreate: () => void;
}

const HOUR = 3600000;
const HOURS_SHOWN = 6;
const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export const EventTimeline: React.FC<EventTimelineProps> = ({
  events,
  now,
  selectedEvent,
  onSelect,
  onCreate,
}) => {
  const start = Math.floor(now / HOUR) * HOUR - HOUR;
  const end = start + HOURS_SHOWN * HOUR;
  const pct = (ms: number) => ((ms - start) / (end - start)) * 100;
  const visible = events
    .map((event) => ({
      event,
      from: new Date(event.starts_at).getTime(),
      to: new Date(event.ends_at).getTime(),
    }))
    .filter(({ from, to }) => to > start && from < end)
    .slice(0, 3);

  return (
    <section
      className="glass-effect rounded-[22px] p-4 hidden lg:block"
      aria-labelledby="events-title"
    >
      <div className="flex items-center justify-between">
        <h2 id="events-title" className="panel-title">
          Event timeline
        </h2>
        <button type="button" onClick={onCreate} className="btn-quiet">
          New event
        </button>
      </div>
      <div className="relative mt-3">
        <div className="flex justify-between text-[11px] text-white/55">
          {Array.from({ length: HOURS_SHOWN }, (_, i) => (
            <span key={i} className="flex-1 border-l border-white/25 pl-1.5">
              {clock(start + i * HOUR)}
            </span>
          ))}
        </div>
        <div className="relative mt-2.5 space-y-1.5 min-h-[36px]">
          {visible.map(({ event, from, to }) => {
            const left = Math.max(0, pct(from));
            const live = from <= now && to > now;
            return (
              <button
                key={event.id}
                type="button"
                onClick={() => onSelect(event)}
                title={`${event.title}, ${clock(from)} to ${clock(to)}`}
                style={{ marginLeft: `${left}%`, width: `${Math.min(100, pct(to)) - left}%` }}
                className={`block h-8 px-3.5 rounded-full text-xs text-left truncate border ${
                  live
                    ? 'bg-accent text-black border-accent'
                    : 'bg-white/10 border-white/15 hover:bg-white/15'
                } ${selectedEvent?.id === event.id ? 'outline outline-2 outline-white/70' : ''}`}
              >
                {event.title} · {event.venue_name}
              </button>
            );
          })}
          {visible.length === 0 && (
            <p className="text-xs text-white/60 pt-2">No events in the next few hours.</p>
          )}
        </div>
        <div
          className="absolute -top-1 bottom-0 border-l border-dashed border-white pointer-events-none"
          style={{ left: `${pct(now)}%` }}
          aria-hidden="true"
        />
      </div>
    </section>
  );
};
