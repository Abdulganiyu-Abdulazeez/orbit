import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  GUEST_MODE,
  createSavedPlace,
  deleteSavedPlace,
  extractApiError,
  getSavedPlaces,
  renameSavedPlace,
  type NewSavedPlace,
  type SavedPlace,
} from '../services/api';
import { deviceSavedPlaces } from '../services/deviceSavedPlaces';
import { haversineMeters } from '../utils/geo';

const store = GUEST_MODE
  ? deviceSavedPlaces
  : {
      list: getSavedPlaces,
      create: createSavedPlace,
      rename: renameSavedPlace,
      remove: deleteSavedPlace,
    };

/** Two points closer than this are the same saved spot. */
const SAME_SPOT_M = 4;

export const savedAt = (saved: SavedPlace[], lat: number, lng: number) =>
  saved.find((s) => haversineMeters(s.latitude, s.longitude, lat, lng) < SAME_SPOT_M);

/** The signed-in person's own saved places. Changing reloadKey fetches them again. */
export function useSavedPlaces(reloadKey: number) {
  const [saved, setSaved] = useState<SavedPlace[]>([]);

  useEffect(() => {
    let cancelled = false;
    store
      .list()
      .then((list) => {
        if (!cancelled) setSaved(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const save = useCallback(async (place: NewSavedPlace) => {
    try {
      const created = await store.create(place);
      setSaved((prev) => [created, ...prev]);
      toast.success(`Saved as ${created.name}`);
      return true;
    } catch (err) {
      toast.error(extractApiError(err, 'Could not save this place.'));
      return false;
    }
  }, []);

  const rename = useCallback(async (id: number, name: string) => {
    try {
      const updated = await store.rename(id, name);
      setSaved((prev) => prev.map((s) => (s.id === id ? updated : s)));
      return true;
    } catch (err) {
      toast.error(extractApiError(err, 'Could not rename this place.'));
      return false;
    }
  }, []);

  const remove = useCallback(async (id: number) => {
    try {
      await store.remove(id);
      setSaved((prev) => prev.filter((s) => s.id !== id));
      toast.success('Removed from your saved places');
    } catch (err) {
      toast.error(extractApiError(err, 'Could not remove this place.'));
    }
  }, []);

  return { saved, save, rename, remove };
}
