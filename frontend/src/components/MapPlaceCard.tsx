import React, { useState } from 'react';
import type { LiveUserCoords } from '../hooks/useAutoMapper';
import type { Location, NewSavedPlace, SavedPlace } from '../services/api';
import type { MapSearchResult } from '../services/liveServices';
import { formatDistance, haversineMeters } from '../utils/geo';
import { PLACE_TYPES } from '../utils/placeTypes';
import { Icon } from './Icon';
import { NameForm } from './NameForm';

type MapPlaceCardProps = {
  userCoords: LiveUserCoords | null;
  /** The person's own saved copy of this spot, if there is one. */
  saved: SavedPlace | undefined;
  onSave: (place: NewSavedPlace) => Promise<boolean>;
  onClose: () => void;
  onNavigate: () => void;
} & (
  | { place: Location; onDetails: () => void; result?: undefined }
  | { result: MapSearchResult; place?: undefined; onDetails?: undefined }
);

const Stat: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div>
    <p className="text-[11px] text-black/50">{label}</p>
    <p className="text-[19px] font-light tracking-tight leading-tight mt-0.5 whitespace-nowrap">
      {value}
    </p>
  </div>
);

export const MapPlaceCard: React.FC<MapPlaceCardProps> = ({
  place,
  result,
  userCoords,
  saved,
  onSave,
  onClose,
  onDetails,
  onNavigate,
}) => {
  const [naming, setNaming] = useState(false);
  const title = place ? place.name : result.name;
  const lat = place ? place.latitude : result.lat;
  const lng = place ? place.longitude : result.lng;
  const distance = userCoords
    ? formatDistance(haversineMeters(userCoords.lat, userCoords.lng, lat, lng))
    : null;
  const subtitle = place
    ? [PLACE_TYPES[place.type].label, place.aliases[0]].filter(Boolean).join(' · ')
    : result.detail;

  return (
    <div className="place-card w-[272px] rounded-[20px] rounded-bl-md bg-[#f1f1ec] text-[#141816] p-4 shadow-2xl">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[17px] leading-snug tracking-tight">{title}</h3>
          {subtitle && <p className="text-xs text-black/55 mt-0.5">{subtitle}</p>}
          {saved && saved.name !== title && (
            <p className="text-xs mt-1">You saved this as {saved.name}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="w-7 h-7 -mr-1 -mt-1 rounded-full flex items-center justify-center hover:bg-black/10 shrink-0"
        >
          <Icon name="close" className="w-3.5 h-3.5" />
        </button>
      </div>

      {place && (
        <div className="grid grid-cols-3 gap-3 mt-3.5">
          <Stat label="Distance" value={distance ?? '–'} />
          <Stat label="Confirmed" value={`${place.confirmation_count}×`} />
          <Stat
            label="Rating"
            value={place.average_rating !== null ? place.average_rating.toFixed(1) : '–'}
          />
        </div>
      )}
      {!place && distance && <p className="text-xs mt-2">{distance} from you</p>}

      <div className="mt-3.5 pt-3 border-t border-black/10">
        {naming ? (
          <NameForm
            tone="light"
            initial={title}
            onSave={(name) => onSave({ name, detail: subtitle, latitude: lat, longitude: lng })}
            onCancel={() => setNaming(false)}
          />
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onNavigate}
              className="flex-1 h-9 rounded-full bg-[#141816] text-white text-xs font-medium hover:bg-black"
            >
              Directions
            </button>
            {onDetails && (
              <button
                type="button"
                onClick={onDetails}
                className="flex-1 h-9 rounded-full bg-black/[0.07] text-xs font-medium hover:bg-black/[0.12]"
              >
                Details
              </button>
            )}
            <button
              type="button"
              onClick={() => setNaming(true)}
              disabled={saved !== undefined}
              aria-label={saved ? 'Saved' : 'Save this place'}
              title={saved ? 'In your saved places' : 'Save this place'}
              className="w-9 h-9 shrink-0 rounded-full bg-black/[0.07] flex items-center justify-center enabled:hover:bg-black/[0.12]"
            >
              <Icon name="bookmark" className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
