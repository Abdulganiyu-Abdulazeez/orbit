import React from 'react';

export const Switch: React.FC<{
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`w-11 h-6 shrink-0 rounded-full p-0.5 transition-colors ${
      checked ? 'bg-accent' : 'bg-white/20'
    }`}
  >
    <span
      className={`block w-5 h-5 rounded-full transition-transform ${
        checked ? 'translate-x-5 bg-black' : 'bg-white'
      }`}
    />
  </button>
);
