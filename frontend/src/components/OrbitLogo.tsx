import React from 'react';

interface OrbitLogoProps {
  className?: string;
}

export const OrbitLogo: React.FC<OrbitLogoProps> = ({ className = 'w-6 h-6 text-white' }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="3.2" strokeWidth={2} />
    <ellipse
      cx="12"
      cy="12"
      rx="9.5"
      ry="4.2"
      transform="rotate(-28 12 12)"
      strokeWidth={1.8}
      strokeLinecap="round"
    />
    <circle cx="18.6" cy="8.4" r="1.5" fill="currentColor" stroke="none" />
  </svg>
);
