import React from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { GUEST_MODE, signOut } from '../services/api';
import type { Weather } from '../services/liveServices';
import { Icon } from './Icon';
import { OrbitLogo } from './OrbitLogo';
import { PillTabs } from './PillTabs';

interface TopBarProps {
  activeTab: 'explore' | 'social';
  onTabChange: (tab: 'explore' | 'social') => void;
  liveFriendCount: number;
  areaName: string;
  weather: Weather | null;
  serverOnline: boolean | null;
  panelsOpen: boolean;
  onTogglePanels: () => void;
  /** The search button, which sits beside the tabs. */
  search: React.ReactNode;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onTabChange,
  liveFriendCount,
  areaName,
  weather,
  serverOnline,
  panelsOpen,
  onTogglePanels,
  search,
}) => {
  const navigate = useNavigate();
  const panelsLabel = panelsOpen ? 'Hide everything but the map' : 'Bring the panels back';

  const handleSignOut = async () => {
    try {
      await signOut();
      toast.success('Signed out');
    } catch {
      toast.success('Signed out on this device');
    } finally {
      navigate('/login');
    }
  };

  const serverLabel =
    serverOnline === null
      ? 'Connecting to the Orbit server'
      : serverOnline
        ? 'Orbit server connected'
        : 'Orbit server is offline';

  return (
    <header className="on-map absolute top-0 inset-x-0 z-30 h-[76px] px-4 lg:px-6 flex items-center justify-between gap-3 pointer-events-none">
      <div className="flex items-center gap-2 lg:gap-3 pointer-events-auto">
        <OrbitLogo className="w-9 h-9 shrink-0 mr-1" />
        <button
          type="button"
          onClick={onTogglePanels}
          aria-label={panelsLabel}
          aria-expanded={panelsOpen}
          title={panelsLabel}
          className="panel-toggle w-11 h-11 shrink-0 rounded-full glass-round flex items-center justify-center text-white hover:bg-white/15"
        >
          <span className="relative">
            <Icon name="panel-left" className="w-5 h-5" />
            <span className="panel-toggle-fill" aria-hidden="true" />
          </span>
        </button>
        <nav aria-label="Main">
          <PillTabs
            label="View"
            look="bar"
            value={activeTab}
            onChange={onTabChange}
            options={[
              { value: 'explore', label: 'Live map' },
              {
                value: 'social',
                label: (
                  <>
                    Friends
                    {liveFriendCount > 0 && (
                      <span className="ml-2 inline-flex min-w-5 h-5 px-1.5 rounded-full bg-accent text-black text-[11px] items-center justify-center">
                        {liveFriendCount}
                      </span>
                    )}
                  </>
                ),
              },
            ]}
          />
        </nav>
        {search}
      </div>

      <div
        inert={!panelsOpen}
        className="top-extras flex items-center gap-2 text-white pointer-events-auto"
      >
        {weather && (
          <div className="hidden md:flex h-11 px-4 rounded-full glass-round items-center gap-2.5 text-sm">
            <span className="hidden xl:inline">{areaName}</span>
            <Icon name="cloud" className="w-[18px] h-[18px]" />
            <span className="text-white/70" title={weather.description}>
              {Math.round(weather.high)}°/{Math.round(weather.low)}°
            </span>
          </div>
        )}
        {!GUEST_MODE && (
          <>
            <div
              role="status"
              aria-label={serverLabel}
              title={serverLabel}
              className="relative w-11 h-11 rounded-full glass-round hidden sm:flex items-center justify-center"
            >
              <Icon name="server" className="w-[18px] h-[18px]" />
              <span
                className={`absolute top-2.5 right-2.5 w-2 h-2 rounded-full ${
                  serverOnline === null
                    ? 'bg-white/50'
                    : serverOnline
                      ? 'bg-accent'
                      : 'bg-[#f4483f]'
                }`}
              />
            </div>
            <button
              type="button"
              onClick={() => navigate('/profile')}
              aria-label="Profile and privacy"
              title="Profile and privacy"
              className="w-11 h-11 rounded-full glass-round flex items-center justify-center hover:bg-white/15"
            >
              <Icon name="user" className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              aria-label="Sign out"
              title="Sign out"
              className="w-11 h-11 rounded-full glass-round hidden sm:flex items-center justify-center hover:bg-white/15"
            >
              <Icon name="signout" className="w-[18px] h-[18px]" />
            </button>
          </>
        )}
      </div>
    </header>
  );
};
