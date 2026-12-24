import React from 'react';
import type { DwellCandidate } from '../hooks/useAutoMapper';

interface DwellPromptCardProps {
  candidate: DwellCandidate;
  onNameSpot: () => void;
  onMarkPrivate: () => void;
  onDismiss: () => void;
}

export const DwellPromptCard: React.FC<DwellPromptCardProps> = ({
  candidate,
  onNameSpot,
  onMarkPrivate,
  onDismiss,
}) => {
  return (
    <div className="fixed bottom-4 right-4 z-40 w-[calc(100vw-2rem)] max-w-sm glass-effect rounded-2xl p-4 border-accent/35 shadow-2xl space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11.5px] font-medium text-accent">
            Auto-Map Detected an Unmapped Spot
          </p>
          <p className="text-xs text-white/80 mt-1 leading-relaxed">
            You&apos;ve been at ({candidate.lat.toFixed(4)}, {candidate.lng.toFixed(4)}) for a few
            minutes. Name it so others in your community can find it?
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="text-white/40 hover:text-white/80 text-xs px-1"
          aria-label="Dismiss prompt"
        >
          ✕
        </button>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onNameSpot}
          className="flex-1 py-2 rounded-xl bg-white text-black hover:bg-white/85 text-xs font-medium transition-colors"
        >
          Name This Spot
        </button>
        <button
          type="button"
          onClick={onMarkPrivate}
          className="px-3 py-2 rounded-xl glass-card hover:bg-white/10 text-xs font-semibold text-white/75"
        >
          Private
        </button>
      </div>
    </div>
  );
};
