import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { OrbitLogo } from '../components/OrbitLogo';
import {
  extractApiError,
  getEventPreview,
  getStoredToken,
  joinEventRoom,
  type EventPreviewData,
} from '../services/api';

export const EventPreview: React.FC = () => {
  const { inviteCode = '' } = useParams();
  const navigate = useNavigate();
  const [event, setEvent] = useState<EventPreviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getEventPreview(inviteCode)
      .then((data) => {
        if (!cancelled) setEvent(data);
      })
      .catch((err) => {
        if (!cancelled) setError(extractApiError(err, 'Event room not found or expired.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [inviteCode]);

  const handleJoin = async () => {
    if (!getStoredToken()) {
      navigate('/login');
      return;
    }
    setJoining(true);
    try {
      await joinEventRoom(inviteCode);
      toast.success('Joined event room! Opening live map...');
      navigate('/map');
    } catch (err) {
      toast.error(extractApiError(err, 'Could not join event room.'));
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#0d1117] text-white flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute top-[-15%] left-[-10%] w-[50%] h-[50%] bg-blue-600/20 rounded-full blur-[120px] pointer-events-none" />
      <div className="glass-effect w-full max-w-md rounded-3xl p-7 space-y-5 relative z-10 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-xl flex items-center justify-center">
            <OrbitLogo className="w-6 h-6 text-white" />
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-blue-300">
              Orbit Event Invite
            </p>
            <h1 className="text-base font-bold">Live Venue Map &amp; Friend Finder</h1>
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-white/60 animate-pulse py-6 text-center">
            Loading event details...
          </p>
        ) : error ? (
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200">
            {error}
          </div>
        ) : event ? (
          <div className="space-y-4">
            <div className="glass-card rounded-2xl p-4 space-y-2">
              <h2 className="text-xl font-bold">{event.title}</h2>
              <p className="text-sm text-blue-300 font-semibold">📍 {event.venue_name}</p>
              {event.description && (
                <p className="text-xs text-white/75 leading-relaxed">{event.description}</p>
              )}
              <div className="text-xs text-white/55 pt-1 space-y-0.5">
                <p>Hosted by {event.host_name}</p>
                <p>{event.participant_count} attending in Orbit</p>
                <p>Ends {new Date(event.ends_at).toLocaleString()}</p>
              </div>
            </div>

            <button
              type="button"
              disabled={joining}
              onClick={() => void handleJoin()}
              className="w-full py-3.5 bg-blue-500 hover:bg-blue-600 disabled:opacity-50 rounded-2xl font-bold text-sm shadow-lg shadow-blue-500/30"
            >
              {joining
                ? 'Joining...'
                : getStoredToken()
                  ? 'Join Event & Open Live Map'
                  : 'Sign In to Join & See Friends Live'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
};
