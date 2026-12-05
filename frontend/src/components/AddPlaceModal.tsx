import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  createLocation,
  createLocationSuggestion,
  extractApiError,
  getNearbyLocations,
  type Campus,
  type Location,
  type LocationType,
} from '../services/api';

interface AddPlaceModalProps {
  campus: Campus;
  initialCoords: { lat: number; lng: number };
  onClose: () => void;
  onCreated: (location: Location) => void;
  onSelectExisting: (location: Location) => void;
}

const TYPE_OPTIONS: Array<{ value: LocationType; label: string }> = [
  { value: 'lecture_hall', label: 'Lecture Hall' },
  { value: 'hostel', label: 'Hostel' },
  { value: 'library', label: 'Library' },
  { value: 'venue', label: 'Event Venue' },
  { value: 'eatery', label: 'Eatery / Buka' },
  { value: 'hangout', label: 'Hangout Spot' },
  { value: 'facility', label: 'Facility' },
  { value: 'gate', label: 'Gate / Entrance' },
  { value: 'transport_stop', label: 'Shuttle / Bus Stop' },
  { value: 'landmark', label: 'Landmark' },
  { value: 'shortcut_node', label: 'Shortcut Junction' },
  { value: 'other', label: 'Other' },
];

export const AddPlaceModal: React.FC<AddPlaceModalProps> = ({
  campus,
  initialCoords,
  onClose,
  onCreated,
  onSelectExisting,
}) => {
  const [name, setName] = useState('');
  const [officialName, setOfficialName] = useState('');
  const [aliasesInput, setAliasesInput] = useState('');
  const [type, setType] = useState<LocationType>('landmark');
  const [description, setDescription] = useState('');
  const [nearbyMatches, setNearbyMatches] = useState<Location[]>([]);
  const [checkingNearby, setCheckingNearby] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setCheckingNearby(true);
    getNearbyLocations(initialCoords.lat, initialCoords.lng, 30)
      .then((matches) => {
        if (!cancelled) setNearbyMatches(matches);
      })
      .catch(() => {
        if (!cancelled) setNearbyMatches([]);
      })
      .finally(() => {
        if (!cancelled) setCheckingNearby(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialCoords.lat, initialCoords.lng]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = name.trim();
    if (cleanedName.length < 2) {
      toast.error('Enter the local name people call this place.');
      return;
    }

    const aliases = aliasesInput
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);

    setSubmitting(true);
    try {
      const created = await createLocation({
        campus: campus.id,
        name: cleanedName,
        official_name: officialName.trim() || undefined,
        description: description.trim() || undefined,
        aliases,
        latitude: initialCoords.lat,
        longitude: initialCoords.lng,
        type,
      });
      toast.success(`Added "${created.name}" to Orbit!`);
      onCreated(created);
    } catch (err) {
      toast.error(extractApiError(err, 'Could not add this location.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddAliasToExisting = async (existing: Location) => {
    const suggested = name.trim();
    if (!suggested) {
      onSelectExisting(existing);
      onClose();
      return;
    }
    setSubmitting(true);
    try {
      await createLocationSuggestion(existing.id, {
        suggested_aliases: [suggested],
        note: 'Submitted via nearby duplicate check',
      });
      toast.success(`Suggested "${suggested}" as a local alias for ${existing.name}`);
      onSelectExisting(existing);
      onClose();
    } catch (err) {
      toast.error(extractApiError(err, 'Could not submit alias suggestion.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="glass-effect w-full max-w-lg rounded-3xl p-6 max-h-[90vh] overflow-y-auto space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Add Missing Place</h2>
            <p className="text-xs text-white/60 mt-0.5">
              {campus.name} • {initialCoords.lat.toFixed(5)}, {initialCoords.lng.toFixed(5)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 glass-card rounded-lg flex items-center justify-center hover:bg-white/10"
            aria-label="Close add place modal"
          >
            ✕
          </button>
        </div>

        {/* Proximity Duplicate Check */}
        {!checkingNearby && nearbyMatches.length > 0 && (
          <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3.5 space-y-2">
            <p className="text-xs font-semibold text-amber-200">
              Nearby place already mapped within 30m:
            </p>
            <div className="space-y-1.5">
              {nearbyMatches.slice(0, 2).map((match) => (
                <div
                  key={match.id}
                  className="flex items-center justify-between gap-2 bg-black/25 rounded-xl px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{match.name}</p>
                    <p className="text-[11px] text-white/50">
                      {match.distance_meters !== null ? `${Math.round(match.distance_meters)}m away` : 'Nearby'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleAddAliasToExisting(match)}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-[11px] font-semibold text-amber-100 shrink-0"
                  >
                    {name.trim() ? 'Add as Alias' : 'View Place'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="place-name" className="block text-xs font-semibold text-white/70 mb-1">
              Local / Popular Name *
            </label>
            <input
              id="place-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Love Garden, Fac Sci Annex, Mama Put Buka"
              className="w-full h-11 glass-input rounded-xl px-3.5 text-sm"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="place-type" className="block text-xs font-semibold text-white/70 mb-1">
                Category *
              </label>
              <select
                id="place-type"
                value={type}
                onChange={(e) => setType(e.target.value as LocationType)}
                className="w-full h-11 glass-input rounded-xl px-3 text-sm bg-[#111928]"
              >
                {TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="place-official" className="block text-xs font-semibold text-white/70 mb-1">
                Official Name (Optional)
              </label>
              <input
                id="place-official"
                type="text"
                value={officialName}
                onChange={(e) => setOfficialName(e.target.value)}
                placeholder="Official sign name if different"
                className="w-full h-11 glass-input rounded-xl px-3.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="place-aliases" className="block text-xs font-semibold text-white/70 mb-1">
              Other Local Aliases / Slang (comma-separated)
            </label>
            <input
              id="place-aliases"
              type="text"
              value={aliasesInput}
              onChange={(e) => setAliasesInput(e.target.value)}
              placeholder="e.g. Multi-P, Jelili Hall, Main Aud"
              className="w-full h-11 glass-input rounded-xl px-3.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="place-desc" className="block text-xs font-semibold text-white/70 mb-1">
              Helpful Local Context (Optional)
            </label>
            <textarea
              id="place-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What helps someone recognize this spot?"
              className="w-full glass-input rounded-xl p-3 text-sm resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 glass-card rounded-xl text-xs font-semibold hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 bg-blue-500 hover:bg-blue-600 disabled:opacity-50 rounded-xl text-xs font-bold shadow-lg shadow-blue-500/25"
            >
              {submitting ? 'Saving...' : 'Save to Community Map'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
