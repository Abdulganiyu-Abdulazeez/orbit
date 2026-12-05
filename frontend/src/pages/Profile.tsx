import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { OrbitLogo } from '../components/OrbitLogo';
import {
  createPrivateZone,
  deletePrivateZone,
  extractApiError,
  getContributorStats,
  getCurrentUser,
  getPrivateZones,
  signOut,
  updateUserProfile,
  type ContributorStats,
  type PrivateZone,
  type UserProfile,
  type YearOfStudy,
} from '../services/api';

const YEAR_OPTIONS: Array<{ value: YearOfStudy; label: string }> = [
  { value: '', label: 'Select level / status' },
  { value: 'freshman', label: '100L / Freshman' },
  { value: 'sophomore', label: '200L / Sophomore' },
  { value: 'junior', label: '300L / Junior' },
  { value: 'senior', label: '400L–500L / Senior' },
  { value: 'graduate', label: 'Postgraduate / Alumni' },
];

export const Profile: React.FC = () => {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [stats, setStats] = useState<ContributorStats | null>(null);
  const [privateZones, setPrivateZones] = useState<PrivateZone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [studentId, setStudentId] = useState('');
  const [universityEmail, setUniversityEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [department, setDepartment] = useState('');
  const [yearOfStudy, setYearOfStudy] = useState<YearOfStudy>('');
  const [bio, setBio] = useState('');

  // Private zone creation
  const [zoneLabel, setZoneLabel] = useState('');
  const [addingZone, setAddingZone] = useState(false);

  const loadProfile = async () => {
    setLoading(true);
    setError(null);
    try {
      const [userData, statsData, zonesData] = await Promise.all([
        getCurrentUser(),
        getContributorStats().catch(() => null),
        getPrivateZones().catch(() => [] as PrivateZone[]),
      ]);
      setProfile(userData);
      setStats(statsData);
      setPrivateZones(zonesData);
      setStudentId(userData.student_id || '');
      setUniversityEmail(userData.university_email || '');
      setPhoneNumber(userData.phone_number || '');
      setDepartment(userData.department || '');
      setYearOfStudy((userData.year_of_study as YearOfStudy) || '');
      setBio(userData.bio || '');
    } catch (err) {
      setError(extractApiError(err, 'Unable to load your profile from the backend.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProfile();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await updateUserProfile({
        student_id: studentId.trim() || null,
        university_email: universityEmail.trim() || null,
        phone_number: phoneNumber.trim(),
        department: department.trim(),
        year_of_study: yearOfStudy,
        bio: bio.trim(),
      });
      setProfile(res.user);
      toast.success(res.message || 'Profile updated');
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to update profile.'));
    } finally {
      setSaving(false);
    }
  };

  const handleAddPrivateZoneAtGps = () => {
    const label = zoneLabel.trim() || 'My Hostel / Home';
    if (!('geolocation' in navigator)) {
      toast.error('Geolocation is not available in this browser.');
      return;
    }
    setAddingZone(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const created = await createPrivateZone({
            label,
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            radius_meters: 80,
          });
          setPrivateZones((prev) => [created, ...prev]);
          setZoneLabel('');
          toast.success(`Private zone "${created.label}" added (80m privacy buffer).`);
        } catch (err) {
          toast.error(extractApiError(err, 'Could not create private zone.'));
        } finally {
          setAddingZone(false);
        }
      },
      () => {
        setAddingZone(false);
        toast.error('Could not read GPS location. Allow location permission first.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleDeletePrivateZone = async (id: number) => {
    try {
      await deletePrivateZone(id);
      setPrivateZones((prev) => prev.filter((z) => z.id !== id));
      toast.success('Private zone removed');
    } catch (err) {
      toast.error(extractApiError(err, 'Could not remove private zone.'));
    }
  };

  const handleLogout = async () => {
    try {
      await signOut();
      toast.success('Signed out');
    } catch {
      toast.success('Signed out locally');
    } finally {
      navigate('/login');
    }
  };

  const displayName = profile
    ? `${profile.user.first_name} ${profile.user.last_name}`.trim() || profile.user.username
    : '';

  return (
    <div className="min-h-screen w-full bg-[#0d1117] text-white relative overflow-y-auto">
      <div className="absolute top-[-15%] left-[-10%] w-[45%] h-[45%] bg-blue-600/15 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-15%] right-[-10%] w-[45%] h-[45%] bg-purple-600/10 rounded-full blur-[120px] pointer-events-none" />

      <header className="relative z-10 px-4 md:px-10 py-4 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/map')}
            className="glass-card px-3 py-2 rounded-xl text-xs font-semibold hover:bg-white/10 transition-colors flex items-center gap-1.5"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Back to Map
          </button>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-lg flex items-center justify-center">
              <OrbitLogo className="w-5 h-5 text-white" />
            </div>
            <span className="font-bold tracking-tight">Orbit Profile &amp; Privacy</span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="glass-card px-3.5 py-2 rounded-xl text-xs font-semibold hover:bg-white/10 transition-colors"
        >
          Sign Out
        </button>
      </header>

      <main className="relative z-10 max-w-2xl mx-auto px-4 py-8 md:py-10 space-y-6">
        {loading ? (
          <div className="glass-effect rounded-2xl p-8 text-center text-sm text-white/60 animate-pulse">
            Loading profile...
          </div>
        ) : error ? (
          <div className="glass-effect rounded-2xl p-6 border-red-500/30 bg-red-500/10 space-y-3">
            <p className="text-sm text-red-200">{error}</p>
            <button
              type="button"
              onClick={() => void loadProfile()}
              className="px-4 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-xs font-semibold text-red-100"
            >
              Retry
            </button>
          </div>
        ) : profile ? (
          <>
            {/* Contributor Stats & Badges */}
            {stats && (
              <div className="glass-effect rounded-3xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-blue-300">
                      Community Mapping Impact
                    </p>
                    <h2 className="text-lg font-bold">Orbit Contributor Score: {stats.contributor_score}</h2>
                  </div>
                  {stats.badges.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 justify-end">
                      {stats.badges.map((badge) => (
                        <span
                          key={badge}
                          className="px-2.5 py-1 rounded-full bg-blue-500/20 border border-blue-400/35 text-[11px] font-bold text-blue-200"
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                  <div className="glass-card rounded-xl p-3">
                    <p className="text-xl font-extrabold">{stats.places_mapped}</p>
                    <p className="text-[11px] text-white/55">Places Mapped</p>
                  </div>
                  <div className="glass-card rounded-xl p-3">
                    <p className="text-xl font-extrabold">{stats.confirmations_given}</p>
                    <p className="text-[11px] text-white/55">Confirmations</p>
                  </div>
                  <div className="glass-card rounded-xl p-3">
                    <p className="text-xl font-extrabold">{stats.shortcuts_mapped}</p>
                    <p className="text-[11px] text-white/55">Shortcuts</p>
                  </div>
                  <div className="glass-card rounded-xl p-3">
                    <p className="text-xl font-extrabold">{stats.traces_contributed}</p>
                    <p className="text-[11px] text-white/55">Walks Mapped</p>
                  </div>
                </div>
              </div>
            )}

            {/* Profile Details Form */}
            <div className="glass-effect rounded-3xl p-6 md:p-8 space-y-6">
              <div className="flex items-center gap-4 pb-6 border-b border-white/10">
                {profile.profile_picture ? (
                  <img
                    src={profile.profile_picture}
                    alt={displayName}
                    className="w-16 h-16 rounded-2xl object-cover border border-white/15"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-xl font-bold">
                    {displayName.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="text-xl font-bold truncate">{displayName}</h1>
                  <p className="text-xs text-white/60 truncate">@{profile.user.username}</p>
                  <p className="text-xs text-white/50 truncate mt-0.5">{profile.user.email}</p>
                </div>
              </div>

              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="profile-email"
                      className="block text-xs font-semibold text-white/70 mb-1.5 uppercase tracking-wider"
                    >
                      Community / University Email
                    </label>
                    <input
                      id="profile-email"
                      type="email"
                      value={universityEmail}
                      onChange={(e) => setUniversityEmail(e.target.value)}
                      placeholder="you@unilag.edu.ng"
                      className="w-full h-11 glass-input rounded-xl px-3.5 text-sm"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-student-id"
                      className="block text-xs font-semibold text-white/70 mb-1.5 uppercase tracking-wider"
                    >
                      Student / Member ID
                    </label>
                    <input
                      id="profile-student-id"
                      type="text"
                      value={studentId}
                      onChange={(e) => setStudentId(e.target.value)}
                      placeholder="Optional ID"
                      className="w-full h-11 glass-input rounded-xl px-3.5 text-sm"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-department"
                      className="block text-xs font-semibold text-white/70 mb-1.5 uppercase tracking-wider"
                    >
                      Department / Area
                    </label>
                    <input
                      id="profile-department"
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="e.g. Computer Science"
                      className="w-full h-11 glass-input rounded-xl px-3.5 text-sm"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-year"
                      className="block text-xs font-semibold text-white/70 mb-1.5 uppercase tracking-wider"
                    >
                      Level / Year
                    </label>
                    <select
                      id="profile-year"
                      value={yearOfStudy}
                      onChange={(e) => setYearOfStudy(e.target.value as YearOfStudy)}
                      className="w-full h-11 glass-input rounded-xl px-3.5 text-sm bg-[#111928]"
                    >
                      {YEAR_OPTIONS.map((opt) => (
                        <option key={opt.value || 'none'} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-phone"
                    className="block text-xs font-semibold text-white/70 mb-1.5 uppercase tracking-wider"
                  >
                    Phone Number
                  </label>
                  <input
                    id="profile-phone"
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="Optional phone number"
                    className="w-full h-11 glass-input rounded-xl px-3.5 text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-bio"
                    className="block text-xs font-semibold text-white/70 mb-1.5 uppercase tracking-wider"
                  >
                    Bio
                  </label>
                  <textarea
                    id="profile-bio"
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Tell your Orbit connections a bit about you..."
                    className="w-full glass-input rounded-xl p-3.5 text-sm resize-none"
                  />
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-6 py-3 bg-blue-500 hover:bg-blue-600 disabled:opacity-50 rounded-xl text-sm font-bold shadow-lg shadow-blue-500/25"
                  >
                    {saving ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>

            {/* Private Zones Manager */}
            <div className="glass-effect rounded-3xl p-6 space-y-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                  Privacy-First Auto-Mapping
                </p>
                <h2 className="text-base font-bold mt-0.5">Private Zones</h2>
                <p className="text-xs text-white/60 mt-1">
                  Auto-Map automatically pauses prompts and trims walking traces inside your Private
                  Zones (e.g., your hostel room or home).
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={zoneLabel}
                  onChange={(e) => setZoneLabel(e.target.value)}
                  placeholder="Label (e.g. Moremi Room, Home)"
                  className="flex-1 h-10 glass-input rounded-xl px-3.5 text-xs"
                />
                <button
                  type="button"
                  disabled={addingZone}
                  onClick={handleAddPrivateZoneAtGps}
                  className="px-4 h-10 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 rounded-xl text-xs font-bold shrink-0"
                >
                  {addingZone ? 'Locating...' : '+ Set Current Location as Private'}
                </button>
              </div>

              {privateZones.length === 0 ? (
                <p className="text-xs text-white/45">No private zones configured yet.</p>
              ) : (
                <div className="space-y-2">
                  {privateZones.map((zone) => (
                    <div
                      key={zone.id}
                      className="glass-card rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-bold">{zone.label}</p>
                        <p className="text-[11px] text-white/50">
                          {zone.latitude.toFixed(4)}, {zone.longitude.toFixed(4)} •{' '}
                          {Math.round(zone.radius_meters)}m radius
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeletePrivateZone(zone.id)}
                        className="px-2.5 py-1 rounded-lg hover:bg-red-500/20 text-red-300 text-xs font-semibold"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
};
