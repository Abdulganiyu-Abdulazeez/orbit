import React, { useState } from 'react';
import { SocialPanel, type PickedSpot } from './SocialPanel';
import type { LiveUserCoords } from '../hooks/useAutoMapper';
import type {
  EventRoom,
  LiveShareSession,
  Location,
  LocationType,
  SavedPlace,
} from '../services/api';
import { GUEST_MODE } from '../services/api';
import { formatDistance, formatDuration, haversineMeters } from '../utils/geo';
import { PLACE_TYPES } from '../utils/placeTypes';
import { Icon } from './Icon';
import { PillTabs } from './PillTabs';
import { SavedList } from './SavedList';
import { Select } from './Select';
import { Switch } from './Switch';

type PlacesTab = 'campus' | 'saved' | 'added';

const KIND_OPTIONS: Array<{ value: string; label: string; color?: string }> = [
  { value: '', label: 'All kinds' },
  ...(Object.keys(PLACE_TYPES) as LocationType[]).map((type) => ({
    value: type,
    label: PLACE_TYPES[type].plural,
    color: PLACE_TYPES[type].color,
  })),
];

interface SidebarProps {
  open: boolean;
  activeTab: 'explore' | 'social';
  currentUserId: number | null;
  locations: Location[];
  /** Every place, whichever kind is picked. */
  allPlaces: Location[];
  saved: SavedPlace[];
  onSavedSelect: (place: SavedPlace) => void;
  onRenameSaved: (id: number, name: string) => Promise<boolean>;
  onRemoveSaved: (id: number) => Promise<void>;
  placePinsShown: boolean;
  onTogglePlacePins: () => void;
  savedPinsShown: boolean;
  onToggleSavedPins: () => void;
  selectedPlace: Location | null;
  pickedSpot: PickedSpot | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onPlaceSelect: (place: Location) => void;
  selectedType: string;
  setSelectedType: (type: string) => void;
  userCoords: LiveUserCoords | null;
  autoMapEnabled: boolean;
  onToggleAutoMap: () => void;
  traceDistanceM: number;
  savingTrace: boolean;
  onSaveTrace: () => void;
  liveFriends: LiveShareSession[];
  activeMyShares: LiveShareSession[];
  microZone: string;
  onChangeMicroZone: (zone: string) => void;
  onRefreshLive: () => void;
  selectedEvent: EventRoom | null;
  onSelectEvent: (event: EventRoom | null) => void;
  onRouteToEvent: (event: EventRoom) => void;
  onOpenCompass: (session: LiveShareSession) => void;
  onFocusFriend: (session: LiveShareSession) => void;
}

/** Confirmations a place needs before Orbit marks it as checked. */
const CONFIRMATIONS_NEEDED = 3;
/** Distances are only worth showing when the person is roughly in the area. */
const NEARBY_LIMIT_M = 15000;

const PlaceRow: React.FC<{
  place: Location;
  selected: boolean;
  distance: number | null;
  order: number;
  onSelect: () => void;
}> = ({ place, selected, distance, order, onSelect }) => {
  const meta = PLACE_TYPES[place.type];
  const steps = place.is_verified
    ? CONFIRMATIONS_NEEDED
    : Math.min(place.confirmation_count, CONFIRMATIONS_NEEDED);
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      style={{ animationDelay: `${Math.min(order, 8) * 35}ms` }}
      className={`row-in w-full text-left rounded-2xl px-3.5 py-3 border transition-colors ${
        selected
          ? 'bg-white/15 border-white/35'
          : 'bg-white/[0.045] border-transparent hover:bg-white/10'
      }`}
    >
      <span className="flex items-start justify-between gap-3">
        <span className="text-sm leading-snug">{place.name}</span>
        <span className="flex items-center gap-1.5 text-xs text-white/75 shrink-0 mt-0.5">
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: meta.color }} />
          {meta.label}
        </span>
      </span>
      {place.aliases.length > 0 && (
        <span className="block text-xs text-white/50 truncate mt-0.5">
          {place.aliases.slice(0, 2).join(', ')}
        </span>
      )}
      <span className="flex items-center gap-3 mt-2.5">
        <span className="flex gap-1 flex-1" aria-hidden="true">
          {Array.from({ length: CONFIRMATIONS_NEEDED }, (_, i) => (
            <span
              key={i}
              className={`h-[3px] flex-1 rounded-full ${i < steps ? 'bg-white' : 'bg-white/15'}`}
            />
          ))}
        </span>
        <span className="text-[11px] text-white/50">
          {place.is_verified ? 'Checked' : `${steps} of ${CONFIRMATIONS_NEEDED} checks`}
        </span>
        {distance !== null && (
          <span className="text-xs">
            {distance < 2500 ? `${formatDuration(distance / 1.3)} walk` : formatDistance(distance)}
          </span>
        )}
      </span>
    </button>
  );
};

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  activeTab,
  currentUserId,
  locations,
  allPlaces,
  saved,
  onSavedSelect,
  onRenameSaved,
  onRemoveSaved,
  placePinsShown,
  onTogglePlacePins,
  savedPinsShown,
  onToggleSavedPins,
  selectedPlace,
  pickedSpot,
  loading,
  error,
  onRetry,
  onPlaceSelect,
  selectedType,
  setSelectedType,
  userCoords,
  autoMapEnabled,
  onToggleAutoMap,
  traceDistanceM,
  savingTrace,
  onSaveTrace,
  liveFriends,
  activeMyShares,
  microZone,
  onChangeMicroZone,
  onRefreshLive,
  selectedEvent,
  onSelectEvent,
  onRouteToEvent,
  onOpenCompass,
  onFocusFriend,
}) => {
  const [tab, setTab] = useState<PlacesTab>(GUEST_MODE ? 'saved' : 'campus');
  const [savedQuery, setSavedQuery] = useState('');

  const distanceTo = (latitude: number, longitude: number) => {
    const meters =
      userCoords && haversineMeters(userCoords.lat, userCoords.lng, latitude, longitude);
    return meters !== null && meters < NEARBY_LIMIT_M ? meters : null;
  };
  const nearestFirst = (a: { distance: number | null }, b: { distance: number | null }) =>
    (a.distance ?? Infinity) - (b.distance ?? Infinity) || 0;

  const added = allPlaces.filter(
    (place) => currentUserId !== null && place.created_by === currentUserId,
  );
  const rows = (tab === 'added' ? added : locations)
    .map((place) => ({ place, distance: distanceTo(place.latitude, place.longitude) }))
    .sort(nearestFirst);
  const wanted = savedQuery.trim().toLowerCase();
  const savedRows = saved
    .filter((s) => `${s.name} ${s.detail}`.toLowerCase().includes(wanted))
    .map((place) => ({ place, distance: distanceTo(place.latitude, place.longitude) }));

  const pinsShown = tab === 'saved' ? savedPinsShown : placePinsShown;
  const pinsLabel = `${pinsShown ? 'Hide' : 'Show'} ${tab === 'saved' ? 'saved places' : 'place names'} on the map`;
  const summary = GUEST_MODE
    ? 'Kept on this device only'
    : loading
      ? 'Loading…'
      : error
        ? 'Waiting for the server'
        : tab === 'campus'
          ? `${locations.length} ${selectedType ? 'found' : 'on campus'}`
          : tab === 'saved'
            ? 'Only you can see these'
            : 'Places you put on the map';

  if (activeTab === 'social') {
    return (
      <aside id="right-panel" inert={!open} className="side-dock glass-effect flex flex-col">
        <div key="social" className="panel-swap flex-1 min-h-0 p-4 flex flex-col gap-3">
          <h2 className="panel-title">Friends and events</h2>
          {GUEST_MODE ? (
            <p className="text-[13px] leading-relaxed text-white/75">
              Finding friends and events needs an Orbit account, and sign-in is not open yet. The
              map, search, live tracking and directions all work without one.
            </p>
          ) : (
            <SocialPanel
              currentUserId={currentUserId}
              pickedSpot={pickedSpot}
              liveFriends={liveFriends}
              activeMyShares={activeMyShares}
              microZone={microZone}
              onChangeMicroZone={onChangeMicroZone}
              onRefreshLive={onRefreshLive}
              selectedEvent={selectedEvent}
              onSelectEvent={onSelectEvent}
              onRouteToEvent={onRouteToEvent}
              onOpenCompass={onOpenCompass}
              onFocusFriend={onFocusFriend}
            />
          )}
        </div>
      </aside>
    );
  }

  return (
    <aside id="right-panel" inert={!open} className="side-dock glass-effect flex flex-col">
      <div key="explore" className="panel-swap flex-1 min-h-0 flex flex-col">
        <div className="p-4 pb-3 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="panel-title">Places</h2>
              <p className="text-xs text-white/55">{summary}</p>
            </div>
            <button
              type="button"
              aria-pressed={pinsShown}
              aria-label={pinsLabel}
              title={pinsLabel}
              onClick={() => (tab === 'saved' ? onToggleSavedPins : onTogglePlacePins)()}
              className="btn-quiet flex items-center gap-1.5 shrink-0"
            >
              <Icon name={pinsShown ? 'eye' : 'eye-off'} />
              {pinsShown ? 'On map' : 'Hidden'}
            </button>
          </div>
          {!GUEST_MODE && (
            <PillTabs
              label="Which places"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'campus', label: 'Campus' },
                { value: 'saved', label: `Saved (${saved.length})` },
                { value: 'added', label: `Added (${added.length})` },
              ]}
            />
          )}
          {tab === 'campus' && (
            <Select
              label="Kind of place"
              options={KIND_OPTIONS}
              value={selectedType}
              onChange={setSelectedType}
              className="w-full"
            />
          )}
          {tab === 'saved' && saved.length > 0 && (
            <input
              type="search"
              value={savedQuery}
              onChange={(e) => setSavedQuery(e.target.value)}
              aria-label="Search your saved places"
              placeholder="Search your saved places"
              className="glass-input w-full h-9 rounded-full px-4 text-xs"
            />
          )}
        </div>

        <div
          key={tab}
          className="panel-swap flex-1 min-h-0 overflow-y-auto thin-scroll px-3 pb-3 space-y-1.5"
        >
          {error && !GUEST_MODE && (
            <div
              className="rounded-2xl bg-[#f4483f]/15 border border-[#f4483f]/35 p-3.5"
              role="alert"
            >
              <p className="text-[13px] leading-relaxed">{error}</p>
              <button type="button" onClick={onRetry} className="btn-solid mt-3">
                Try now
              </button>
            </div>
          )}
          {loading &&
            !error &&
            !GUEST_MODE &&
            rows.length === 0 &&
            Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="skeleton h-[88px] rounded-2xl" aria-hidden="true" />
            ))}
          {tab === 'saved' && (
            <SavedList
              places={savedRows}
              onSelect={onSavedSelect}
              onRename={onRenameSaved}
              onRemove={onRemoveSaved}
            />
          )}
          {tab !== 'saved' &&
            rows.map(({ place, distance }, order) => (
              <PlaceRow
                key={place.id}
                order={order}
                place={place}
                distance={distance}
                selected={selectedPlace?.id === place.id}
                onSelect={() => onPlaceSelect(place)}
              />
            ))}
          {(GUEST_MODE || (!loading && !error)) &&
            (tab === 'saved' ? savedRows : rows).length === 0 && (
              <p className="text-[13px] text-white/65 px-1 py-4">
                {tab === 'saved'
                  ? saved.length > 0
                    ? 'None of your saved places match that.'
                    : 'Nothing saved yet. Open any place and press the bookmark to keep it under your own name.'
                  : tab === 'added'
                    ? 'You have not added a place yet. Use the pin button on the map to add one.'
                    : selectedType
                      ? 'None of these on the map yet.'
                      : 'No places yet. Use the pin button on the map to add the first one.'}
              </p>
            )}
        </div>

        {!GUEST_MODE && (
          <div className="px-4 py-3 border-t border-white/10 flex items-center justify-between gap-3">
            <div>
              <p className="text-[13px]">Map as I walk</p>
              <p className="text-[11px] text-white/50">
                {autoMapEnabled
                  ? `${formatDistance(traceDistanceM)} recorded`
                  : 'Finds new shortcuts from your walks'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {autoMapEnabled && (
                <button
                  type="button"
                  disabled={savingTrace || traceDistanceM < 25}
                  onClick={onSaveTrace}
                  className="btn-solid disabled:opacity-40"
                >
                  {savingTrace ? 'Saving…' : 'Save walk'}
                </button>
              )}
              <Switch label="Map as I walk" checked={autoMapEnabled} onChange={onToggleAutoMap} />
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
