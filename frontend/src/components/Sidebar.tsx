import React from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { OrbitLogo } from './OrbitLogo';
import { SocialPanel } from './SocialPanel';
import {
  signOut,
  type Campus,
  type EventRoom,
  type LiveShareSession,
  type Location,
  type LocationType,
} from '../services/api';
import { formatDistance } from '../utils/geo';

interface SidebarProps {
  activeTab: 'explore' | 'social';
  setActiveTab: (tab: 'explore' | 'social') => void;
  currentUserId: number | null;
  campus: Campus | null;
  locations: Location[];
  selectedPlace: Location | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onPlaceSelect: (place: Location) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  selectedType: string;
  setSelectedType: (type: string) => void;
  isPickingLocation: boolean;
  onTogglePickLocation: () => void;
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

const LOCATION_TYPE_OPTIONS: Array<{ value: '' | LocationType; label: string }> = [
  { value: '', label: 'All' },
  { value: 'lecture_hall', label: 'Halls' },
  { value: 'hostel', label: 'Hostels' },
  { value: 'venue', label: 'Venues' },
  { value: 'eatery', label: 'Eateries' },
  { value: 'hangout', label: 'Hangouts' },
  { value: 'library', label: 'Libraries' },
  { value: 'gate', label: 'Gates' },
  { value: 'facility', label: 'Facilities' },
  { value: 'transport_stop', label: 'Shuttles' },
  { value: 'landmark', label: 'Landmarks' },
];

const formatTypeLabel = (type: LocationType): string => {
  return type.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  currentUserId,
  campus,
  locations,
  selectedPlace,
  loading,
  error,
  onRetry,
  onPlaceSelect,
  searchQuery,
  setSearchQuery,
  selectedType,
  setSelectedType,
  isPickingLocation,
  onTogglePickLocation,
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
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await signOut();
      toast.success('Logged out successfully');
    } catch {
      toast.success('Signed out locally');
    } finally {
      navigate('/login');
    }
  };

  return (
    <>
      <div className="md:hidden fixed bottom-[42vh] left-1/2 -translate-x-1/2 w-12 h-1.5 bg-white/20 rounded-full z-40 mb-2" />

      <div className="fixed bottom-0 left-0 w-full h-[42vh] md:relative md:bottom-auto md:w-[21.5rem] md:h-full glass-effect md:rounded-none rounded-t-[32px] p-4 md:p-5 flex flex-col gap-3.5 z-30 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-500/20 shrink-0">
              <OrbitLogo className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-bold tracking-tight">Orbit</h1>
              <p className="text-[10px] text-white/55 truncate font-semibold">
                {campus ? campus.name : 'Localized Community Map'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="glass-card p-2 rounded-lg text-xs font-semibold hover:bg-white/10 transition-colors"
              title="Profile & Privacy"
              aria-label="Profile & Privacy"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                />
              </svg>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="glass-card p-2 rounded-lg text-xs font-semibold hover:bg-white/10 transition-colors"
              title="Sign Out"
              aria-label="Sign Out"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                />
              </svg>
            </button>
          </div>
        </div>

        {/* Primary Tabs: Explore vs Social & Live */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white/5">
          <button
            type="button"
            onClick={() => setActiveTab('explore')}
            className={`py-2 rounded-lg text-xs font-bold transition-colors ${
              activeTab === 'explore' ? 'bg-blue-500 text-white' : 'text-white/65 hover:text-white'
            }`}
          >
            Explore Map
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('social')}
            className={`py-2 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${
              activeTab === 'social' ? 'bg-blue-500 text-white' : 'text-white/65 hover:text-white'
            }`}
          >
            <span>Social &amp; Live</span>
            {liveFriends.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-emerald-500 text-[10px] text-white font-extrabold">
                {liveFriends.length}
              </span>
            )}
          </button>
        </div>

        {activeTab === 'social' ? (
          <SocialPanel
            currentUserId={currentUserId}
            campus={campus}
            selectedPlace={selectedPlace}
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
        ) : (
          <>
            {/* Quick Mapping Actions */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onTogglePickLocation}
                className={`py-2 px-2.5 rounded-xl text-xs font-bold transition-colors ${
                  isPickingLocation
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-blue-500/20 hover:bg-blue-500/30 border border-blue-400/30 text-blue-200'
                }`}
              >
                {isPickingLocation ? 'Cancel Pin Drop' : '+ Drop Pin'}
              </button>
              <button
                type="button"
                onClick={onToggleAutoMap}
                className={`py-2 px-2.5 rounded-xl text-xs font-bold transition-colors ${
                  autoMapEnabled
                    ? 'bg-emerald-500/25 border border-emerald-400/45 text-emerald-200'
                    : 'glass-card hover:bg-white/10 text-white/75'
                }`}
                title="Opt-in passive GPS dwell & shortcut mapping"
              >
                {autoMapEnabled ? '● Auto-Map ON' : 'Auto-Map OFF'}
              </button>
            </div>

            {autoMapEnabled && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-emerald-200">
                  Walk recorded: <strong>{formatDistance(traceDistanceM)}</strong>
                </span>
                <button
                  type="button"
                  disabled={savingTrace || traceDistanceM < 25}
                  onClick={onSaveTrace}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-600 disabled:opacity-40 text-[10px] font-bold text-white"
                >
                  {savingTrace ? 'Saving...' : 'Save Path'}
                </button>
              </div>
            )}

            {/* Search */}
            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search local names & aliases..."
                className="w-full h-10 glass-input rounded-xl pl-9 pr-4 text-xs md:text-sm"
              />
              <svg
                className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
            </div>

            {/* Category pills */}
            <div className="flex gap-1.5 overflow-x-auto pb-1 shrink-0">
              {LOCATION_TYPE_OPTIONS.map((option) => {
                const active = selectedType === option.value;
                return (
                  <button
                    key={option.value || 'all'}
                    type="button"
                    onClick={() => setSelectedType(option.value)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-blue-500 text-white'
                        : 'glass-card text-white/70 hover:bg-white/10'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            {/* Locations list */}
            <div className="flex flex-col gap-2 flex-1 min-h-0">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-white/75 uppercase tracking-wider">
                  {loading ? 'Loading places...' : 'Local Places'}
                </h2>
                {!loading && !error && (
                  <span className="text-[11px] text-white/50">{locations.length} mapped</span>
                )}
              </div>

              <div className="flex flex-col gap-2 overflow-y-auto pr-1">
                {loading ? (
                  <div className="glass-card rounded-xl p-5 text-center text-xs text-white/50 animate-pulse">
                    Loading local places...
                  </div>
                ) : error ? (
                  <div className="glass-card rounded-xl p-3.5 border-red-500/30 bg-red-500/10 space-y-2.5">
                    <p className="text-xs text-red-200">{error}</p>
                    <button
                      type="button"
                      onClick={onRetry}
                      className="px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-xs font-semibold text-red-100"
                    >
                      Retry
                    </button>
                  </div>
                ) : locations.length > 0 ? (
                  locations.map((spot) => (
                    <button
                      key={spot.id}
                      type="button"
                      onClick={() => onPlaceSelect(spot)}
                      className={`w-full text-left glass-card rounded-xl p-3 flex items-center gap-2.5 cursor-pointer hover:bg-white/10 transition-colors ${
                        selectedPlace?.id === spot.id ? 'border-blue-400/60 bg-blue-500/10' : ''
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h3 className="text-xs md:text-sm font-bold truncate">{spot.name}</h3>
                          {spot.is_verified && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 font-semibold shrink-0">
                              ✓
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-white/50 truncate">
                          <span>{formatTypeLabel(spot.type)}</span>
                          {spot.aliases.length > 0 && (
                            <span className="truncate text-white/40">
                              • {spot.aliases.slice(0, 2).join(', ')}
                            </span>
                          )}
                          {spot.average_rating !== null && (
                            <span className="text-yellow-400/90 shrink-0">
                              • ★{spot.average_rating.toFixed(1)}
                            </span>
                          )}
                        </div>
                      </div>
                      <svg
                        className="w-4 h-4 text-white/30 shrink-0"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M9 5l7 7-7 7"
                        />
                      </svg>
                    </button>
                  ))
                ) : (
                  <div className="glass-card rounded-xl p-5 text-center space-y-2">
                    <p className="text-xs text-white/60">
                      {searchQuery || selectedType
                        ? 'No mapped places match your search.'
                        : 'No places mapped yet. Drop a pin to add the first one!'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
};
