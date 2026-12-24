import React, { useState } from 'react';
import type { SavedPlace } from '../services/api';
import { formatDistance } from '../utils/geo';
import { Icon } from './Icon';
import { NameForm } from './NameForm';

interface SavedListProps {
  places: Array<{ place: SavedPlace; distance: number | null }>;
  onSelect: (place: SavedPlace) => void;
  onRename: (id: number, name: string) => Promise<boolean>;
  onRemove: (id: number) => Promise<void>;
}

/** The person's own saved places, each with rename and remove. */
export const SavedList: React.FC<SavedListProps> = ({ places, onSelect, onRename, onRemove }) => {
  const [editing, setEditing] = useState<number | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);

  return (
    <>
      {places.map(({ place, distance }, order) =>
        editing === place.id ? (
          <div key={place.id} className="rounded-2xl bg-white/10 p-3">
            <NameForm
              initial={place.name}
              onSave={(name) => onRename(place.id, name)}
              onCancel={() => setEditing(null)}
            />
          </div>
        ) : (
          <div
            key={place.id}
            style={{ animationDelay: `${Math.min(order, 8) * 35}ms` }}
            className="row-in rounded-2xl bg-white/[0.045] hover:bg-white/10 transition-colors flex items-center"
          >
            <button
              type="button"
              onClick={() => onSelect(place)}
              className="flex-1 min-w-0 text-left pl-3.5 py-3"
            >
              <span className="block text-sm truncate">{place.name}</span>
              <span className="block text-xs text-white/55 truncate mt-0.5">
                {[distance !== null && `${formatDistance(distance)} away`, place.detail]
                  .filter(Boolean)
                  .join(', ') || `Saved ${new Date(place.created_at).toLocaleDateString()}`}
              </span>
            </button>
            {confirming === place.id ? (
              <span className="flex gap-1.5 px-2.5">
                <button
                  type="button"
                  className="btn-solid !px-3"
                  onClick={() => void onRemove(place.id)}
                >
                  Remove
                </button>
                <button
                  type="button"
                  className="btn-quiet !px-3"
                  onClick={() => setConfirming(null)}
                >
                  Keep
                </button>
              </span>
            ) : (
              <span className="flex px-1.5">
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Rename ${place.name}`}
                  title="Rename"
                  onClick={() => setEditing(place.id)}
                >
                  <Icon name="pencil" />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove ${place.name}`}
                  title="Remove"
                  onClick={() => setConfirming(place.id)}
                >
                  <Icon name="trash" />
                </button>
              </span>
            )}
          </div>
        ),
      )}
    </>
  );
};
