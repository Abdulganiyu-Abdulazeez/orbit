import React from 'react';
import { Icon } from './Icon';
import { NameForm } from './NameForm';

interface ArrivalCardProps {
  name: string;
  onSave: (name: string) => Promise<boolean>;
  onClose: () => void;
}

/** Shown on reaching a destination: offers to keep it under a name of the person's choosing. */
export const ArrivalCard: React.FC<ArrivalCardProps> = ({ name, onSave, onClose }) => (
  <div
    role="dialog"
    aria-label="You have arrived"
    className="map-notice glass-effect !whitespace-normal w-[min(360px,calc(100%-32px))] rounded-[22px] p-4"
  >
    <div className="flex items-start gap-3 mb-3">
      <span className="w-9 h-9 shrink-0 rounded-full bg-accent text-black flex items-center justify-center">
        <Icon name="check" className="w-[18px] h-[18px]" />
      </span>
      <div className="min-w-0">
        <h3 className="panel-title leading-tight">You&apos;ve arrived</h3>
        <p className="text-[13px] text-white/70 mt-0.5">
          Save {name} so you can find it again? Call it whatever you like.
        </p>
      </div>
    </div>
    <NameForm initial={name} onSave={onSave} onCancel={onClose} cancelLabel="Not now" />
  </div>
);
