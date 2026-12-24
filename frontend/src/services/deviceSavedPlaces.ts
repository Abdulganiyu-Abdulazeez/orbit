import type { NewSavedPlace, SavedPlace } from './api';

const KEY = 'orbitSavedPlaces';

function read(): SavedPlace[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? (list as SavedPlace[]) : [];
  } catch {
    return [];
  }
}

const write = (list: SavedPlace[]) => localStorage.setItem(KEY, JSON.stringify(list));

/** Saved places kept on this device, for people using Orbit without an account. */
export const deviceSavedPlaces = {
  list: async () => read(),
  create: async (place: NewSavedPlace): Promise<SavedPlace> => {
    const created = { ...place, id: Date.now(), created_at: new Date().toISOString() };
    write([created, ...read()]);
    return created;
  },
  rename: async (id: number, name: string): Promise<SavedPlace> => {
    const list = read().map((p) => (p.id === id ? { ...p, name } : p));
    write(list);
    return list.find((p) => p.id === id)!;
  },
  remove: async (id: number) => write(read().filter((p) => p.id !== id)),
};
