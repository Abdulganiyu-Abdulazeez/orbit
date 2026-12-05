import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  createEventRoom,
  extractApiError,
  getEvents,
  getFriendships,
  joinEventRoom,
  removeFriendship,
  respondFriendRequest,
  searchUsers,
  sendFriendRequest,
  startLiveShare,
  stopAllLiveShares,
  type Campus,
  type EventRoom,
  type Friendship,
  type LiveShareSession,
  type Location,
  type PublicUser,
} from '../services/api';

interface SocialPanelProps {
  currentUserId: number | null;
  campus: Campus | null;
  selectedPlace: Location | null;
  liveFriends: LiveShareSession[];
  activeMyShares: LiveShareSession[];
  microZone: string;
  onChangeMicroZone: (zone: string) => void;
  onRefreshLive: () => void;
  onSelectEvent: (event: EventRoom | null) => void;
  selectedEvent: EventRoom | null;
  onRouteToEvent: (event: EventRoom) => void;
  onOpenCompass: (session: LiveShareSession) => void;
  onFocusFriend: (session: LiveShareSession) => void;
}

const MICRO_ZONE_PRESETS = [
  'Near Main Stage',
  'By Entrance',
  'Food / Bar Area',
  'VIP Section',
  'Parking / Gate',
];

export const SocialPanel: React.FC<SocialPanelProps> = ({
  currentUserId,
  campus,
  selectedPlace,
  liveFriends,
  activeMyShares,
  microZone,
  onChangeMicroZone,
  onRefreshLive,
  onSelectEvent,
  selectedEvent,
  onRouteToEvent,
  onOpenCompass,
  onFocusFriend,
}) => {
  const [subTab, setSubTab] = useState<'events' | 'friends'>('events');
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [events, setEvents] = useState<EventRoom[]>([]);
  const [loading, setLoading] = useState(true);

  // Friend search
  const [userSearch, setUserSearch] = useState('');
  const [searchResults, setSearchResults] = useState<PublicUser[]>([]);

  // Event creation & join
  const [showCreateEvent, setShowCreateEvent] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [venueName, setVenueName] = useState('');
  const [durationHours, setDurationHours] = useState(4);
  const [joinCode, setJoinCode] = useState('');
  const [shareMinutes, setShareMinutes] = useState(120);
  const [busy, setBusy] = useState(false);

  const loadSocialData = async () => {
    setLoading(true);
    try {
      const [fr, ev] = await Promise.all([getFriendships(), getEvents()]);
      setFriendships(fr);
      setEvents(ev);
    } catch {
      // Keep honest empty state
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSocialData();
  }, []);

  useEffect(() => {
    if (selectedPlace && showCreateEvent && !venueName) {
      setVenueName(selectedPlace.name);
    }
  }, [selectedPlace, showCreateEvent, venueName]);

  useEffect(() => {
    if (userSearch.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      searchUsers(userSearch.trim())
        .then(setSearchResults)
        .catch(() => setSearchResults([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [userSearch]);

  const acceptedFriends = friendships.filter((f) => f.status === 'accepted');
  const incomingRequests = friendships.filter(
    (f) => f.status === 'pending' && f.addressee === currentUserId
  );
  const outgoingRequests = friendships.filter(
    (f) => f.status === 'pending' && f.requester === currentUserId
  );

  const handleSendFriendRequest = async (userId: number) => {
    try {
      await sendFriendRequest({ addressee: userId });
      toast.success('Connection request sent');
      setUserSearch('');
      setSearchResults([]);
      await loadSocialData();
    } catch (err) {
      toast.error(extractApiError(err, 'Could not send request.'));
    }
  };

  const handleRespond = async (id: number, action: 'accept' | 'decline') => {
    try {
      await respondFriendRequest(id, action);
      toast.success(action === 'accept' ? 'Connection accepted!' : 'Request declined');
      await loadSocialData();
    } catch (err) {
      toast.error(extractApiError(err, 'Could not update request.'));
    }
  };

  const handleRemoveFriend = async (id: number) => {
    try {
      await removeFriendship(id);
      toast.success('Connection removed');
      await loadSocialData();
    } catch (err) {
      toast.error(extractApiError(err, 'Could not remove connection.'));
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim() || !venueName.trim()) {
      toast.error('Enter an event title and venue name.');
      return;
    }
    const targetLat = selectedPlace?.latitude ?? campus?.latitude ?? 6.5158;
    const targetLng = selectedPlace?.longitude ?? campus?.longitude ?? 3.3898;
    const endsAt = new Date(Date.now() + durationHours * 3600 * 1000).toISOString();

    setBusy(true);
    try {
      const created = await createEventRoom({
        title: eventTitle.trim(),
        venue_name: venueName.trim(),
        location: selectedPlace?.id ?? null,
        latitude: targetLat,
        longitude: targetLng,
        ends_at: endsAt,
      });
      setEvents((prev) => [created, ...prev]);
      onSelectEvent(created);
      setEventTitle('');
      setVenueName('');
      setShowCreateEvent(false);
      toast.success(`Event Room created! Invite code: ${created.invite_code}`);
    } catch (err) {
      toast.error(extractApiError(err, 'Could not create event room.'));
    } finally {
      setBusy(false);
    }
  };

  const handleJoinEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setBusy(true);
    try {
      const joined = await joinEventRoom(joinCode.trim());
      toast.success(`Joined "${joined.title}"`);
      setJoinCode('');
      await loadSocialData();
      onSelectEvent(joined);
      onRefreshLive();
    } catch (err) {
      toast.error(extractApiError(err, 'Invalid or expired invite code.'));
    } finally {
      setBusy(false);
    }
  };

  const handleStartLive = async (scope: 'friends' | 'event', eventId?: number) => {
    setBusy(true);
    try {
      await startLiveShare({
        scope,
        event: eventId ?? null,
        duration_minutes: shareMinutes,
        micro_zone: microZone.trim() || undefined,
      });
      toast.success(
        scope === 'event'
          ? 'Live location sharing started in Event Room!'
          : 'Sharing live location with your connections!'
      );
      onRefreshLive();
    } catch (err) {
      toast.error(extractApiError(err, 'Could not start live sharing.'));
    } finally {
      setBusy(false);
    }
  };

  const handleStopLive = async () => {
    setBusy(true);
    try {
      await stopAllLiveShares();
      toast.success('Ghost Mode ON — all live sharing stopped.');
      onRefreshLive();
    } catch (err) {
      toast.error(extractApiError(err, 'Could not stop live sharing.'));
    } finally {
      setBusy(false);
    }
  };

  const copyInviteLink = async (event: EventRoom) => {
    const link = `${window.location.origin}/event/${event.invite_code}`;
    try {
      await navigator.clipboard.writeText(link);
      toast.success(`Copied invite link (${event.invite_code})`);
    } catch {
      toast.success(`Invite code: ${event.invite_code}`);
    }
  };

  const isCurrentlySharing = activeMyShares.some((s) => s.is_currently_live);

  return (
    <div className="flex flex-col gap-3 flex-1 min-h-0 overflow-y-auto pr-1">
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => setSubTab('events')}
          className={`py-1.5 rounded-xl text-xs font-semibold transition-colors ${
            subTab === 'events' ? 'bg-blue-500 text-white' : 'glass-card text-white/70'
          }`}
        >
          Events &amp; Live ({liveFriends.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('friends')}
          className={`py-1.5 rounded-xl text-xs font-semibold transition-colors ${
            subTab === 'friends' ? 'bg-blue-500 text-white' : 'glass-card text-white/70'
          }`}
        >
          Connections ({acceptedFriends.length})
        </button>
      </div>

      {/* Live Location Sharing Controls */}
      <div className="glass-card rounded-xl p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold">
            {isCurrentlySharing ? '🟢 Sharing Live Now' : 'Live Location Share'}
          </span>
          {isCurrentlySharing && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleStopLive()}
              className="px-2.5 py-1 rounded-lg bg-red-500/25 hover:bg-red-500/35 text-[11px] font-bold text-red-200"
            >
              Ghost Mode (Stop)
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {[30, 60, 120, 240].map((mins) => (
            <button
              key={mins}
              type="button"
              onClick={() => setShareMinutes(mins)}
              className={`flex-1 py-1 rounded-lg text-[11px] font-semibold ${
                shareMinutes === mins
                  ? 'bg-blue-500/30 border border-blue-400/50 text-blue-200'
                  : 'bg-white/5 text-white/60'
              }`}
            >
              {mins < 60 ? `${mins}m` : `${mins / 60}h`}
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          <input
            type="text"
            value={microZone}
            onChange={(e) => onChangeMicroZone(e.target.value)}
            placeholder="Venue tag (e.g. Near Main Stage)"
            className="w-full h-9 glass-input rounded-lg px-2.5 text-xs"
          />
          <div className="flex flex-wrap gap-1">
            {MICRO_ZONE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onChangeMicroZone(preset)}
                className="px-2 py-0.5 rounded-md bg-white/5 hover:bg-white/10 text-[10px] text-white/70"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleStartLive('friends')}
          className="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-xs font-bold"
        >
          Share Live With All Connections
        </button>
      </div>

      {/* Live Friends Radar List */}
      {liveFriends.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            Friends Live Right Now
          </p>
          {liveFriends.map((sess) => (
            <div
              key={sess.id}
              className="glass-card rounded-xl p-2.5 border-emerald-400/25 flex items-center justify-between gap-2"
            >
              <button
                type="button"
                onClick={() => onFocusFriend(sess)}
                className="text-left min-w-0 flex-1"
              >
                <p className="text-xs font-bold truncate">{sess.user_info.name}</p>
                <p className="text-[10px] text-emerald-300 truncate">
                  {sess.micro_zone || sess.event_title || 'Live on map'}
                </p>
              </button>
              <button
                type="button"
                onClick={() => onOpenCompass(sess)}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-[11px] font-bold text-emerald-200 shrink-0"
              >
                Compass
              </button>
            </div>
          ))}
        </div>
      )}

      {subTab === 'events' ? (
        <div className="space-y-3">
          {/* Join by Invite Code */}
          <form onSubmit={handleJoinEvent} className="flex gap-1.5">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Event invite code..."
              className="flex-1 h-9 glass-input rounded-xl px-3 text-xs uppercase"
            />
            <button
              type="submit"
              disabled={busy || !joinCode.trim()}
              className="px-3 h-9 rounded-xl bg-blue-500 hover:bg-blue-600 disabled:opacity-50 text-xs font-bold"
            >
              Join
            </button>
          </form>

          <button
            type="button"
            onClick={() => setShowCreateEvent((v) => !v)}
            className="w-full py-2 glass-card hover:bg-white/10 rounded-xl text-xs font-semibold"
          >
            {showCreateEvent ? 'Cancel New Event' : '+ Create Event / Party Venue Room'}
          </button>

          {showCreateEvent && (
            <form onSubmit={handleCreateEvent} className="glass-card rounded-xl p-3 space-y-2.5">
              <input
                type="text"
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="Event title (e.g. Freshers Night)"
                className="w-full h-9 glass-input rounded-lg px-2.5 text-xs"
                required
              />
              <input
                type="text"
                value={venueName}
                onChange={(e) => setVenueName(e.target.value)}
                placeholder="Venue (uses selected place if chosen)"
                className="w-full h-9 glass-input rounded-lg px-2.5 text-xs"
                required
              />
              <div className="flex items-center justify-between text-xs text-white/70">
                <span>Duration (hours)</span>
                <select
                  value={durationHours}
                  onChange={(e) => setDurationHours(Number(e.target.value))}
                  className="glass-input rounded-lg px-2 py-1 text-xs bg-[#111928]"
                >
                  {[2, 4, 6, 8, 12].map((h) => (
                    <option key={h} value={h}>
                      {h} hours
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 rounded-lg bg-blue-500 hover:bg-blue-600 text-xs font-bold"
              >
                Create Event Room
              </button>
            </form>
          )}

          {loading ? (
            <p className="text-xs text-white/50 text-center py-3">Loading events...</p>
          ) : events.length === 0 ? (
            <div className="glass-card rounded-xl p-4 text-center text-xs text-white/60">
              No active event rooms yet. Create one for your next party, hangout, or campus meetup.
            </div>
          ) : (
            <div className="space-y-2">
              {events.map((ev) => {
                const isSelected = selectedEvent?.id === ev.id;
                return (
                  <div
                    key={ev.id}
                    className={`glass-card rounded-xl p-3 space-y-2 ${
                      isSelected ? 'border-purple-400/50 bg-purple-500/10' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectEvent(isSelected ? null : ev)}
                        className="text-left min-w-0 flex-1"
                      >
                        <h4 className="text-xs font-bold truncate">{ev.title}</h4>
                        <p className="text-[11px] text-white/60 truncate">
                          📍 {ev.venue_name} • {ev.participant_count} joined
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyInviteLink(ev)}
                        className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold shrink-0"
                        title="Copy invite link"
                      >
                        {ev.invite_code}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onRouteToEvent(ev)}
                        className="py-1.5 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 text-[11px] font-semibold text-blue-200"
                      >
                        Route to Venue
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleStartLive('event', ev.id)}
                        className="py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-[11px] font-semibold text-emerald-200"
                      >
                        Share Live Here
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Find people */}
          <div className="space-y-1.5">
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Find friends by name or username..."
              className="w-full h-9 glass-input rounded-xl px-3 text-xs"
            />
            {searchResults.length > 0 && (
              <div className="glass-card rounded-xl p-2 space-y-1">
                {searchResults.map((u) => (
                  <div key={u.id} className="flex items-center justify-between gap-2 px-1.5 py-1">
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{u.name}</p>
                      <p className="text-[10px] text-white/50 truncate">@{u.username}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSendFriendRequest(u.id)}
                      className="px-2.5 py-1 rounded-lg bg-blue-500 hover:bg-blue-600 text-[11px] font-bold shrink-0"
                    >
                      Add
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Incoming requests */}
          {incomingRequests.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-blue-300">
                Incoming Requests
              </p>
              {incomingRequests.map((req) => (
                <div
                  key={req.id}
                  className="glass-card rounded-xl p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{req.requester_info.name}</p>
                    <p className="text-[10px] text-white/50">@{req.requester_info.username}</p>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => void handleRespond(req.id, 'accept')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500 text-[11px] font-bold"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRespond(req.id, 'decline')}
                      className="px-2 py-1 rounded-lg glass-card text-[11px]"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Accepted friends */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-white/60">
              Your Connections
            </p>
            {acceptedFriends.length === 0 ? (
              <div className="glass-card rounded-xl p-4 text-center text-xs text-white/55">
                No connections yet. Search above to connect with friends.
              </div>
            ) : (
              acceptedFriends.map((f) => {
                const other = f.requester === currentUserId ? f.addressee_info : f.requester_info;
                return (
                  <div
                    key={f.id}
                    className="glass-card rounded-xl p-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{other.name}</p>
                      <p className="text-[10px] text-white/50">@{other.username}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRemoveFriend(f.id)}
                      className="px-2 py-1 rounded-lg hover:bg-red-500/20 text-[10px] text-white/50 hover:text-red-200"
                    >
                      Remove
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {outgoingRequests.length > 0 && (
            <p className="text-[11px] text-white/45">
              {outgoingRequests.length} pending sent request{outgoingRequests.length > 1 ? 's' : ''}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
