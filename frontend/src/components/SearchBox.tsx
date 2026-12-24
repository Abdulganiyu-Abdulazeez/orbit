import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getLocations, type Location, type SavedPlace } from '../services/api';
import { findCampusNames, getCampusNames } from '../services/campusNames';
import { searchMap, type LatLng, type MapSearchResult } from '../services/liveServices';
import { haversineMeters } from '../utils/geo';
import { matchOrbitPlace } from '../utils/mapPlaces';
import { PLACE_TYPES } from '../utils/placeTypes';
import { Icon } from './Icon';

interface SearchBoxProps {
  getCenter: () => LatLng;
  saved: SavedPlace[];
  onSelectSaved: (place: SavedPlace) => void;
  onSelectPlace: (place: Location) => void;
  onSelectResult: (result: MapSearchResult) => void;
}

type Hit =
  | { kind: 'saved'; id: string; title: string; detail: string; saved: SavedPlace }
  | { kind: 'campus'; id: string; title: string; detail: string; place: Location }
  | { kind: 'name' | 'map'; id: string; title: string; detail: string; result: MapSearchResult };

const HEADINGS = {
  saved: 'Your saved places',
  campus: 'On campus',
  name: 'On campus',
  map: 'Elsewhere',
};

/** The wider search can return a campus building the map already named. */
const SAME_BUILDING_M = 80;

/** Search button that opens into a field. Looks through Orbit's own places and the wider map. */
export const SearchBox: React.FC<SearchBoxProps> = ({
  getCenter,
  saved,
  onSelectSaved,
  onSelectPlace,
  onSelectResult,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [campusNames, setCampusNames] = useState<MapSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
    setHits([]);
    inputRef.current?.blur();
  }, []);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    getCampusNames()
      .then(setCampusNames)
      .catch(() => {});
  }, [open]);

  // Ctrl+K, or a plain slash when not typing, opens search from anywhere
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest('input, textarea, select');
      const shortcut = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      if (shortcut || (e.key === '/' && !typing)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open, close]);

  const text = query.trim();
  useEffect(() => {
    if (text.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      const [campus, map] = await Promise.allSettled([
        getLocations({ search: text }),
        text.length < 3 ? Promise.resolve([]) : searchMap(text, getCenter(), controller.signal),
      ]);
      if (controller.signal.aborted) return;
      setHits([
        ...(campus.status === 'fulfilled' ? campus.value.slice(0, 6) : []).map((place): Hit => ({
          kind: 'campus',
          id: `campus-${place.id}`,
          title: place.name,
          detail: [PLACE_TYPES[place.type].label, ...place.aliases.slice(0, 2)].join(', '),
          place,
        })),
        ...(map.status === 'fulfilled' ? map.value : []).map((result): Hit => ({
          kind: 'map',
          id: `map-${result.id}`,
          title: result.name,
          detail: result.detail,
          result,
        })),
      ]);
      setFailed(campus.status === 'rejected' && map.status === 'rejected');
      setActive(0);
      setSearching(false);
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text, getCenter]);

  // Saved places are already here, so they show while the rest is still being looked up
  const savedHits = saved
    .filter((s) => `${s.name} ${s.detail}`.toLowerCase().includes(text.toLowerCase()))
    .slice(0, 4)
    .map((s): Hit => ({
      kind: 'saved',
      id: `saved-${s.id}`,
      title: s.name,
      detail: s.detail,
      saved: s,
    }));
  // So do the names on the campus map, leaving out any that Orbit has its own record of
  const orbitPlaces = hits.flatMap((hit) => (hit.kind === 'campus' ? [hit.place] : []));
  const nameHits = findCampusNames(campusNames, text)
    .filter((result) => !matchOrbitPlace(result, orbitPlaces))
    .slice(0, 6)
    .map((result): Hit => ({
      kind: 'name',
      id: `name-${result.id}`,
      title: result.name,
      detail: result.detail,
      result,
    }));
  const elsewhere = hits.filter(
    (hit) =>
      hit.kind === 'map' &&
      !nameHits.some(
        (n) =>
          n.kind === 'name' &&
          n.title.toLowerCase() === hit.title.toLowerCase() &&
          haversineMeters(n.result.lat, n.result.lng, hit.result.lat, hit.result.lng) <
            SAME_BUILDING_M,
      ),
  );
  const shown =
    text.length < 2
      ? []
      : [...savedHits, ...hits.filter((hit) => hit.kind === 'campus'), ...nameHits, ...elsewhere];

  const choose = (hit: Hit) => {
    if (hit.kind === 'saved') onSelectSaved(hit.saved);
    else if (hit.kind === 'campus') onSelectPlace(hit.place);
    else onSelectResult(hit.result);
    close();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') close();
    if (shown.length === 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i + step + shown.length) % shown.length);
    }
    if (e.key === 'Enter' && shown[active]) {
      // Otherwise the same key press also lands on the card that opens
      e.preventDefault();
      choose(shown[active]);
    }
  };

  return (
    <div ref={rootRef} className="search-box text-white" data-open={open}>
      <div className="search-field glass-round">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Search"
          aria-expanded={open}
          title="Search (Ctrl + K)"
          className="w-11 h-11 shrink-0 flex items-center justify-center"
        >
          <Icon name="search" className="w-[18px] h-[18px]" />
        </button>
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          tabIndex={open ? 0 : -1}
          role="combobox"
          aria-label="Search places"
          aria-expanded={shown.length > 0}
          aria-controls="search-results"
          aria-activedescendant={shown[active]?.id}
          placeholder="A hall, eatery, street or area"
          className="flex-1 min-w-0 bg-transparent text-sm outline-none placeholder:text-white/50"
        />
        {open && (
          <button
            type="button"
            onClick={close}
            aria-label="Close search"
            className="w-9 h-9 mr-1 shrink-0 rounded-full flex items-center justify-center hover:bg-white/15"
          >
            <Icon name="close" className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && text.length >= 2 && (
        <div className="search-results menu-in glass-effect">
          <ul id="search-results" role="listbox" aria-label="Search results">
            {shown.map((hit, i) => (
              <React.Fragment key={hit.id}>
                {(i === 0 || HEADINGS[shown[i - 1].kind] !== HEADINGS[hit.kind]) && (
                  <li role="presentation" className="px-3 pt-2 pb-1 text-xs text-white/55">
                    {HEADINGS[hit.kind]}
                  </li>
                )}
                <li
                  id={hit.id}
                  role="option"
                  aria-selected={i === active}
                  onPointerMove={() => setActive(i)}
                  onClick={() => choose(hit)}
                  className={`px-3 py-2 rounded-xl cursor-pointer ${i === active ? 'bg-white/15' : ''}`}
                >
                  <span className="block text-sm truncate">{hit.title}</span>
                  {hit.detail && (
                    <span className="block text-xs text-white/55 truncate">{hit.detail}</span>
                  )}
                </li>
              </React.Fragment>
            ))}
          </ul>
          {shown.length === 0 && (
            <p className="px-3 py-2.5 text-[13px] text-white/75">
              {searching
                ? 'Searching…'
                : failed
                  ? 'Search beyond campus is not answering right now. Try again in a moment.'
                  : 'Nothing found. Try another name or a nearby street.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
