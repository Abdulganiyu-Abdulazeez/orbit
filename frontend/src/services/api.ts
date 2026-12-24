import axios from 'axios';

export const TOKEN_STORAGE_KEY = 'authToken';

const rawApiUrl = import.meta.env.VITE_API_URL || 'http://localhost:8000/api/';
const API_URL = rawApiUrl.endsWith('/') ? rawApiUrl : `${rawApiUrl}/`;

/**
 * TEMPORARY: skip login while the UI is being designed. Only active on the Vite dev server,
 * and turns itself off once VITE_GOOGLE_CLIENT_ID is set. The API still enforces auth.
 */
export const AUTH_BYPASS =
  import.meta.env.DEV && !(import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

/**
 * A build without VITE_API_URL has no Orbit server behind it. The map, search, tracking and
 * directions still work; accounts, friends, events and community places are left out.
 */
export const GUEST_MODE = import.meta.env.PROD && !(import.meta.env.VITE_API_URL || '').trim();

export type LocationType =
  | 'lecture_hall'
  | 'hostel'
  | 'library'
  | 'facility'
  | 'venue'
  | 'eatery'
  | 'gate'
  | 'landmark'
  | 'transport_stop'
  | 'hangout'
  | 'shortcut_node'
  | 'other';

export type YearOfStudy = '' | 'freshman' | 'sophomore' | 'junior' | 'senior' | 'graduate';

export interface UserSummary {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
}

export interface PublicUser {
  id: number;
  username: string;
  name: string;
  profile_picture: string;
}

export interface UserProfile {
  id: number;
  user: UserSummary;
  student_id: string | null;
  university_email: string | null;
  phone_number: string;
  profile_picture: string;
  department: string;
  year_of_study: string;
  bio: string;
  created_at: string;
  updated_at: string;
}

export interface AuthResponse {
  message: string;
  token: string;
  user: UserProfile;
  expires_at: string;
}

export interface VerifyTokenResponse {
  valid: boolean;
  user: UserProfile;
  expires_at: string;
}

export interface Campus {
  id: number;
  name: string;
  slug: string;
  description: string;
  latitude: number;
  longitude: number;
  radius: number;
  boundary: [number, number][];
  is_active: boolean;
  location_count: number;
  shortcut_count: number;
}

export interface Location {
  id: number;
  campus: number;
  name: string;
  official_name: string;
  description: string;
  aliases: string[];
  latitude: number;
  longitude: number;
  type: LocationType;
  status: 'active' | 'closed' | 'moved';
  is_verified: boolean;
  visit_count: number;
  confirmation_count: number;
  last_confirmed_at: string | null;
  created_by: number | null;
  average_rating: number | null;
  review_count: number;
  user_confirmed: boolean;
  distance_meters: number | null;
}

export interface Review {
  id: number;
  user: number;
  user_name: string;
  location: number;
  rating: number;
  comment: string;
  created_at: string;
}

export interface LocationEditSuggestion {
  id: number;
  location: number;
  suggested_by: number;
  suggested_by_name: string;
  suggested_name: string;
  suggested_aliases: string[];
  suggested_description: string;
  note: string;
  upvotes: number;
  user_upvoted: boolean;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

export interface ContributorStats {
  places_mapped: number;
  verified_places: number;
  confirmations_given: number;
  suggestions_submitted: number;
  shortcuts_mapped: number;
  reviews_written: number;
  traces_contributed: number;
  contributor_score: number;
  badges: string[];
}

/** A spot the person kept for themselves, under their own name for it. */
export interface SavedPlace {
  id: number;
  name: string;
  detail: string;
  latitude: number;
  longitude: number;
  created_at: string;
}

export type NewSavedPlace = Omit<SavedPlace, 'id' | 'created_at'>;

export interface PrivateZone {
  id: number;
  label: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
  created_at: string;
}

export interface DwellDismissal {
  id: number;
  latitude: number;
  longitude: number;
  radius_meters: number;
  reason: 'private' | 'dismissed';
  created_at: string;
}

export interface CommunityShortcut {
  id: number;
  campus: number;
  name: string;
  description: string;
  coordinates: [number, number][];
  distance_meters: number;
  estimated_walk_seconds: number;
  walk_count: number;
  unique_walker_count: number;
  is_well_lit: boolean;
  daytime_only: boolean;
  is_verified: boolean;
  created_by: number | null;
  created_by_name: string;
  created_at: string;
}

export interface RouteStep {
  instruction: string;
  distance_meters: number;
  duration_seconds: number;
  is_shortcut: boolean;
  shortcut_id?: number;
  landmark: string | null;
  coordinate: [number, number];
}

export interface OrbitRouteResponse {
  engine: string;
  mode: 'shortcut' | 'paved' | 'drive';
  /** Part of the line is straight because no real path was found. Never show it as a route. */
  is_estimate: boolean;
  /** Seconds lost to traffic. Only on driving routes from a live-traffic provider. */
  traffic_delay_seconds?: number;
  distance_meters: number;
  duration_seconds: number;
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
  steps: RouteStep[];
  used_shortcuts: Array<{
    id: number;
    name: string;
    distance_meters: number;
    is_well_lit: boolean;
    daytime_only: boolean;
  }>;
}

export interface Friendship {
  id: number;
  requester: number;
  addressee: number;
  requester_info: PublicUser;
  addressee_info: PublicUser;
  status: 'pending' | 'accepted' | 'declined' | 'blocked';
  created_at: string;
  updated_at: string;
}

export interface EventRoom {
  id: number;
  host: number;
  host_info: PublicUser;
  title: string;
  description: string;
  location: number | null;
  venue_name: string;
  latitude: number;
  longitude: number;
  starts_at: string;
  ends_at: string;
  invite_code: string;
  participants_info: PublicUser[];
  participant_count: number;
  is_joined: boolean;
  is_active: boolean;
  created_at: string;
}

export interface EventPreviewData {
  id: number;
  title: string;
  description: string;
  venue_name: string;
  latitude: number;
  longitude: number;
  starts_at: string;
  ends_at: string;
  invite_code: string;
  host_name: string;
  participant_count: number;
}

export interface LiveShareSession {
  id: number;
  user: number;
  user_info: PublicUser;
  scope: 'friends' | 'circle' | 'event';
  circle: number | null;
  event: number | null;
  event_title: string | null;
  expires_at: string;
  is_active: boolean;
  is_currently_live: boolean;
  last_latitude: number | null;
  last_longitude: number | null;
  last_accuracy: number | null;
  last_heading: number | null;
  micro_zone: string;
  last_updated_at: string | null;
  created_at: string;
}

export interface UpdateProfilePayload {
  student_id?: string | null;
  university_email?: string | null;
  phone_number?: string;
  profile_picture?: string;
  department?: string;
  year_of_study?: YearOfStudy;
  bio?: string;
}

export interface UpdateProfileResponse {
  message: string;
  user: UserProfile;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function clearStoredToken(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}

export function getLiveWebSocketUrl(): string | null {
  const token = getStoredToken();
  if (!token) return null;
  try {
    const parsed = new URL(API_URL, window.location.origin);
    const protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${parsed.host}/ws/live/?token=${encodeURIComponent(token)}`;
  } catch {
    return null;
  }
}

export function extractApiError(error: unknown, fallback = 'Request failed'): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data;
    if (typeof data === 'string' && data.trim()) {
      return data;
    }
    if (data && typeof data === 'object') {
      const record = data as Record<string, unknown>;
      if (typeof record.error === 'string') return record.error;
      if (typeof record.detail === 'string') return record.detail;
      if (typeof record.message === 'string') return record.message;
      const firstKey = Object.keys(record)[0];
      if (firstKey) {
        const value = record[firstKey];
        if (Array.isArray(value) && typeof value[0] === 'string') {
          return `${firstKey}: ${value[0]}`;
        }
        if (typeof value === 'string') {
          return `${firstKey}: ${value}`;
        }
      }
    }
    if (!error.response) {
      return `Can't reach the Orbit server at ${new URL(API_URL, window.location.origin).host}. Start the backend and this page will reconnect by itself.`;
    }
    if (error.message) return error.message;
  }
  return fallback;
}

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  if (GUEST_MODE) throw new Error('This version of Orbit has no server.');
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// --- Auth & Profile (Google-Only Sign-In) ---

export const signOut = async (): Promise<void> => {
  try {
    await api.post('auth/sign-out/');
  } finally {
    clearStoredToken();
  }
};

export const verifyToken = async (token: string): Promise<VerifyTokenResponse> => {
  const res = await api.post<VerifyTokenResponse>('auth/verify-token/', { token });
  return res.data;
};

export const checkBackend = async (): Promise<boolean> => {
  try {
    await api.get('health/', { timeout: 4000 });
    return true;
  } catch {
    return false;
  }
};

let devSession: Promise<void> | null = null;

/** AUTH_BYPASS only: sign in as the backend's local test user (needs ALLOW_DEV_LOGIN=True). */
export const startDevSession = (): Promise<void> => {
  devSession ??= api
    .post<AuthResponse>('auth/dev-login/')
    .then((res) => setStoredToken(res.data.token))
    .finally(() => {
      devSession = null;
    });
  return devSession;
};

export const googleAuth = async (accessToken: string): Promise<AuthResponse> => {
  const res = await api.post<AuthResponse>('auth/google/', { access_token: accessToken });
  return res.data;
};

export const getCurrentUser = async (): Promise<UserProfile> => {
  const res = await api.get<UserProfile>('user/me/');
  return res.data;
};

export const updateUserProfile = async (
  payload: UpdateProfilePayload
): Promise<UpdateProfileResponse> => {
  const res = await api.put<UpdateProfileResponse>('user/profile/update/', payload);
  return res.data;
};

export const getContributorStats = async (): Promise<ContributorStats> => {
  const res = await api.get<ContributorStats>('user/stats/');
  return res.data;
};

// --- Zones, Locations, Confirmations & Suggestions ---

export const getCampuses = async (): Promise<Campus[]> => {
  const res = await api.get<Campus[]>('campuses/');
  return res.data;
};

export const getLocations = async (params?: {
  search?: string;
  type?: string;
  campus?: number;
}): Promise<Location[]> => {
  const query: Record<string, string | number> = {};
  if (params?.search?.trim()) query.search = params.search.trim();
  if (params?.type?.trim()) query.type = params.type.trim();
  if (params?.campus) query.campus = params.campus;
  const res = await api.get<Location[]>('locations/', { params: query });
  return res.data;
};

export const getNearbyLocations = async (
  lat: number,
  lng: number,
  radius = 35
): Promise<Location[]> => {
  const res = await api.get<Location[]>('locations/nearby/', {
    params: { lat, lng, radius },
  });
  return res.data;
};

export const createLocation = async (payload: {
  campus: number;
  name: string;
  official_name?: string;
  description?: string;
  aliases?: string[];
  latitude: number;
  longitude: number;
  type: LocationType;
}): Promise<Location> => {
  const res = await api.post<Location>('locations/', payload);
  return res.data;
};

export const confirmLocation = async (
  locationId: number
): Promise<{ confirmed: boolean; already_confirmed: boolean; location: Location }> => {
  const res = await api.post<{ confirmed: boolean; already_confirmed: boolean; location: Location }>(
    `locations/${locationId}/confirm/`
  );
  return res.data;
};

export const recordLocationVisit = async (locationId: number): Promise<{ visit_count: number }> => {
  const res = await api.post<{ visit_count: number }>(`locations/${locationId}/visit/`);
  return res.data;
};

export const getLocationSuggestions = async (
  locationId: number
): Promise<LocationEditSuggestion[]> => {
  const res = await api.get<LocationEditSuggestion[]>(`locations/${locationId}/suggestions/`);
  return res.data;
};

export const createLocationSuggestion = async (
  locationId: number,
  payload: {
    suggested_name?: string;
    suggested_aliases?: string[];
    suggested_description?: string;
    note?: string;
  }
): Promise<LocationEditSuggestion> => {
  const res = await api.post<LocationEditSuggestion>(
    `locations/${locationId}/suggestions/`,
    payload
  );
  return res.data;
};

export const upvoteLocationSuggestion = async (
  suggestionId: number
): Promise<LocationEditSuggestion> => {
  const res = await api.post<LocationEditSuggestion>(`suggestions/${suggestionId}/upvote/`);
  return res.data;
};

export const getReviews = async (locationId: number): Promise<Review[]> => {
  const res = await api.get<Review[]>('reviews/', { params: { location_id: locationId } });
  return res.data;
};

export const createReview = async (payload: {
  location: number;
  rating: number;
  comment: string;
}): Promise<Review> => {
  const res = await api.post<Review>('reviews/', payload);
  return res.data;
};

// --- Phase 3: Auto-Map, Private Zones, Traces & Shortcuts ---

export const getSavedPlaces = async (): Promise<SavedPlace[]> => {
  const res = await api.get<SavedPlace[]>('saved-places/');
  return res.data;
};

export const createSavedPlace = async (place: NewSavedPlace): Promise<SavedPlace> => {
  const res = await api.post<SavedPlace>('saved-places/', place);
  return res.data;
};

export const renameSavedPlace = async (id: number, name: string): Promise<SavedPlace> => {
  const res = await api.patch<SavedPlace>(`saved-places/${id}/`, { name });
  return res.data;
};

export const deleteSavedPlace = async (id: number): Promise<void> => {
  await api.delete(`saved-places/${id}/`);
};

export const getPrivateZones = async (): Promise<PrivateZone[]> => {
  const res = await api.get<PrivateZone[]>('private-zones/');
  return res.data;
};

export const createPrivateZone = async (payload: {
  label: string;
  latitude: number;
  longitude: number;
  radius_meters?: number;
}): Promise<PrivateZone> => {
  const res = await api.post<PrivateZone>('private-zones/', payload);
  return res.data;
};

export const deletePrivateZone = async (id: number): Promise<void> => {
  await api.delete(`private-zones/${id}/`);
};

export const getDwellDismissals = async (): Promise<DwellDismissal[]> => {
  const res = await api.get<DwellDismissal[]>('dwell-dismissals/');
  return res.data;
};

export const createDwellDismissal = async (payload: {
  latitude: number;
  longitude: number;
  radius_meters?: number;
  reason: 'private' | 'dismissed';
}): Promise<DwellDismissal> => {
  const res = await api.post<DwellDismissal>('dwell-dismissals/', payload);
  return res.data;
};

export const getShortcuts = async (campusId?: number): Promise<CommunityShortcut[]> => {
  const params = campusId ? { campus: campusId } : undefined;
  const res = await api.get<CommunityShortcut[]>('shortcuts/', { params });
  return res.data;
};

export const createShortcut = async (payload: {
  campus: number;
  name: string;
  description?: string;
  coordinates: [number, number][];
  is_well_lit?: boolean;
  daytime_only?: boolean;
}): Promise<CommunityShortcut> => {
  const res = await api.post<CommunityShortcut>('shortcuts/', payload);
  return res.data;
};

export const submitTrace = async (payload: {
  campus?: number;
  coordinates: [number, number][];
  duration_seconds: number;
}): Promise<{
  stored: boolean;
  reason?: string;
  matched_shortcut?: CommunityShortcut | null;
  promoted_shortcut?: CommunityShortcut | null;
}> => {
  const res = await api.post('traces/', payload);
  return res.data;
};

// --- Phase 4: Native Landmark-Aware Hybrid Routing ---

export const computeRoute = async (payload: {
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
  mode?: 'shortcut' | 'paved';
  destination_name?: string;
}): Promise<OrbitRouteResponse> => {
  const res = await api.post<OrbitRouteResponse>('routes/', payload);
  return res.data;
};

// --- Phase 5: Connections, Event Rooms & Live Location Sharing ---

export const searchUsers = async (q: string): Promise<PublicUser[]> => {
  const res = await api.get<PublicUser[]>('users/search/', { params: { q } });
  return res.data;
};

export const getFriendships = async (): Promise<Friendship[]> => {
  const res = await api.get<Friendship[]>('friends/');
  return res.data;
};

export const sendFriendRequest = async (payload: {
  addressee?: number;
  username?: string;
}): Promise<Friendship> => {
  const res = await api.post<Friendship>('friends/', payload);
  return res.data;
};

export const respondFriendRequest = async (
  friendshipId: number,
  action: 'accept' | 'decline' | 'block'
): Promise<Friendship> => {
  const res = await api.post<Friendship>(`friends/${friendshipId}/respond/`, { action });
  return res.data;
};

export const removeFriendship = async (friendshipId: number): Promise<void> => {
  await api.delete(`friends/${friendshipId}/`);
};

export const getEvents = async (): Promise<EventRoom[]> => {
  const res = await api.get<EventRoom[]>('events/');
  return res.data;
};

export const createEventRoom = async (payload: {
  title: string;
  description?: string;
  location?: number | null;
  venue_name: string;
  latitude: number;
  longitude: number;
  starts_at?: string;
  ends_at: string;
}): Promise<EventRoom> => {
  const res = await api.post<EventRoom>('events/', payload);
  return res.data;
};

export const joinEventRoom = async (inviteCode: string): Promise<EventRoom> => {
  const res = await api.post<EventRoom>('events/join/', { invite_code: inviteCode });
  return res.data;
};

export const getEventPreview = async (inviteCode: string): Promise<EventPreviewData> => {
  const res = await api.get<EventPreviewData>(`events/preview/${encodeURIComponent(inviteCode)}/`);
  return res.data;
};

export const getEventLiveLocations = async (eventId: number): Promise<LiveShareSession[]> => {
  const res = await api.get<LiveShareSession[]>(`events/${eventId}/live/`);
  return res.data;
};

export const getMyLiveShares = async (): Promise<LiveShareSession[]> => {
  const res = await api.get<LiveShareSession[]>('live-shares/');
  return res.data;
};

export const startLiveShare = async (payload: {
  scope: 'friends' | 'circle' | 'event';
  event?: number | null;
  circle?: number | null;
  duration_minutes: number;
  micro_zone?: string;
}): Promise<LiveShareSession> => {
  const res = await api.post<LiveShareSession>('live-shares/', payload);
  return res.data;
};

export const pingLiveShare = async (payload: {
  latitude: number;
  longitude: number;
  accuracy?: number;
  heading?: number | null;
  micro_zone?: string;
}): Promise<{ active: boolean; updated: number; sessions?: LiveShareSession[] }> => {
  const res = await api.post('live-shares/ping/', payload);
  return res.data;
};

export const stopAllLiveShares = async (): Promise<{ stopped: number }> => {
  const res = await api.post<{ stopped: number }>('live-shares/stop/');
  return res.data;
};

export const getLiveFriends = async (): Promise<LiveShareSession[]> => {
  const res = await api.get<LiveShareSession[]>('live-shares/friends/');
  return res.data;
};

export default api;
