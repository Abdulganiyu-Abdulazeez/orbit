import React from 'react';
import { useNavigate } from 'react-router-dom';
import { OrbitLogo } from '../components/OrbitLogo';
import { GUEST_MODE } from '../services/api';

export const Landing: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen w-full relative overflow-y-auto overflow-x-hidden flex flex-col">
      <div className="absolute inset-0 bg-gradient-to-br from-[#0f172a] via-[#1e293b] to-[#0d1117]" />
      <div className="absolute top-[-20%] left-[-10%] w-[60%] h-[60%] bg-blue-600/20 rounded-full blur-[120px] animate-pulse" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[60%] h-[60%] bg-purple-600/10 rounded-full blur-[120px] animate-pulse" />

      <div
        className="absolute inset-0 opacity-10"
        style={{
          backgroundImage: 'radial-gradient(#3b82f6 1px, transparent 1px)',
          backgroundSize: '50px 50px',
        }}
      />

      <header className="relative z-10 px-4 md:px-12 py-4 md:py-6 flex justify-between items-center">
        <div className="flex items-center gap-2 md:gap-3">
          <div className="w-10 h-10 md:w-12 md:h-12 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-500/30">
            <OrbitLogo className="w-6 h-6 md:w-7 md:h-7 text-white" />
          </div>
          <div>
            <h1 className="text-lg md:text-2xl font-bold tracking-tight">Orbit</h1>
            <p className="text-[10px] text-white/50 uppercase tracking-widest font-semibold hidden sm:block">
              Community Navigation
            </p>
          </div>
        </div>
        <div className="flex gap-2 md:gap-3">
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="glass-card px-4 py-2 md:px-6 md:py-2.5 rounded-xl text-sm md:text-base font-semibold hover:bg-white/10 transition-all"
          >
            {GUEST_MODE ? 'Open the map' : 'Continue with Google'}
          </button>
        </div>
      </header>

      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 md:px-12 py-12 md:py-20">
        <div className="max-w-5xl mx-auto text-center space-y-6 md:space-y-8">
          <h2 className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-bold leading-tight px-4">
            Maps Built by the People
            <br />
            <span className="bg-gradient-to-r from-blue-400 to-purple-500 bg-clip-text text-transparent">
              Who Actually Walk Them
            </span>
          </h2>

          <p className="text-base md:text-lg lg:text-xl text-white/70 max-w-2xl mx-auto leading-relaxed px-4">
            Orbit runs on OpenStreetMap with local names, community-mapped shortcuts, and live
            location sharing so you never get lost on campus or miss your friends at a venue.
          </p>

          <div className="flex flex-col sm:flex-row gap-3 md:gap-4 justify-center items-center pt-4 md:pt-8 px-4">
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="w-full sm:w-auto px-7 md:px-9 py-3.5 md:py-4 bg-blue-500 hover:bg-blue-600 rounded-2xl font-bold shadow-lg shadow-blue-500/30 transition-all duration-200 hover:scale-105 text-sm md:text-base"
            >
              {GUEST_MODE ? 'Open the map' : 'Continue with Google'}
            </button>
          </div>
        </div>
      </main>

      <footer className="relative z-10 px-6 md:px-12 py-8 border-t border-white/5">
        <div className="max-w-6xl mx-auto flex justify-center text-sm text-white/40">
          <p>© 2026 Orbit • OpenStreetMap &amp; Community Navigation</p>
        </div>
      </footer>
    </div>
  );
};
