import type { LocationType } from '../services/api';

interface PlaceTypeMeta {
  label: string;
  plural: string;
  color: string;
  /** SVG path data on a 24x24 grid, drawn as a stroke. */
  icon: string;
}

export const PLACE_TYPES: Record<LocationType, PlaceTypeMeta> = {
  lecture_hall: {
    label: 'Lecture hall',
    plural: 'Lecture halls',
    color: '#8ec5ff',
    icon: 'M3 9l9-5 9 5-9 5-9-5zM7 11.5V16c0 1.2 2.2 2.5 5 2.5s5-1.3 5-2.5v-4.5M21 9v6',
  },
  hostel: {
    label: 'Hostel',
    plural: 'Hostels',
    color: '#d6f26b',
    icon: 'M3 18V6M3 14h18v4M21 14v-2a3 3 0 00-3-3h-7v5M7 11.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3z',
  },
  library: {
    label: 'Library',
    plural: 'Libraries',
    color: '#cdb4ff',
    icon: 'M12 6.5C10 5 7 4.7 4 5v13c3-.3 6 0 8 1.5M12 6.5C14 5 17 4.7 20 5v13c-3-.3-6 0-8 1.5M12 6.5v13',
  },
  venue: {
    label: 'Event venue',
    plural: 'Venues',
    color: '#ff9fb2',
    icon: 'M4 8a2 2 0 002-2h12a2 2 0 002 2v2.5a1.5 1.5 0 000 3V16a2 2 0 00-2 2H6a2 2 0 00-2-2v-2.5a1.5 1.5 0 000-3V8zM14 6v12',
  },
  eatery: {
    label: 'Eatery',
    plural: 'Eateries',
    color: '#ffc078',
    icon: 'M7 3v7a2 2 0 01-4 0V3M5 12v9M16 3c-2 1-3 3.5-3 6.500V13h3m0-10v18',
  },
  hangout: {
    label: 'Hangout spot',
    plural: 'Hangouts',
    color: '#ffb3e0',
    icon: 'M5 9h11v5a4 4 0 01-4 4H9a4 4 0 01-4-4V9zM16 10h2a2 2 0 010 4h-2M8 3v2.500M12 3v2.5',
  },
  facility: {
    label: 'Facility',
    plural: 'Facilities',
    color: '#a5e8d8',
    icon: 'M5 21V5a2 2 0 012-2h7a2 2 0 012 2v16M16 10h1a2 2 0 012 2v9M3 21h18M9 7h3M9 11h3M9 15h3',
  },
  gate: {
    label: 'Gate',
    plural: 'Gates',
    color: '#ffe27a',
    icon: 'M4 21V10a8 8 0 0116 0v11M4 21h16M9 21V9.500M15 21V9.500M12 21V8',
  },
  transport_stop: {
    label: 'Shuttle stop',
    plural: 'Shuttle stops',
    color: '#8ee3f5',
    icon: 'M5 16V6a2 2 0 012-2h10a2 2 0 012 2v10a1 1 0 01-1 1H6a1 1 0 01-1-1zM5 11h14M8 17v2.500M16 17v2.500M8 14h.01M16 14h.01',
  },
  landmark: {
    label: 'Landmark',
    plural: 'Landmarks',
    color: '#f2f2ee',
    icon: 'M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11zM12 12.500a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  },
  shortcut_node: {
    label: 'Shortcut junction',
    plural: 'Shortcut junctions',
    color: '#d6f26b',
    icon: 'M6 20V9a4 4 0 014-4h8M15 2l3 3-3 3',
  },
  other: {
    label: 'Other',
    plural: 'Other places',
    color: '#c9ccc8',
    icon: 'M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11z',
  },
};
