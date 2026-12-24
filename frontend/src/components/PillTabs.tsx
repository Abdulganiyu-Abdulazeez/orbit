import React, { useLayoutEffect, useRef, useState } from 'react';

interface PillTabsProps<T extends string | number> {
  label: string;
  options: ReadonlyArray<{ value: T; label: React.ReactNode }>;
  /** null when nothing is picked. */
  value: T | null;
  onChange: (value: T) => void;
  /** 'bar' is the large glass pair in the top bar; 'light' is the white pill used in panels. */
  look?: 'light' | 'bar';
  className?: string;
}

/** A row of choices with one highlight that glides to whichever is picked. */
export function PillTabs<T extends string | number>({
  label,
  options,
  value,
  onChange,
  look = 'light',
  className = '',
}: PillTabsProps<T>) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);

  // Measured rather than assumed, because labels differ in width and can change while showing
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => {
      const picked = root.querySelector<HTMLElement>('[aria-pressed="true"]');
      setPill(picked ? { left: picked.offsetLeft, width: picked.offsetWidth } : null);
    };
    measure();
    const observer = new ResizeObserver(measure);
    root.querySelectorAll('button').forEach((button) => observer.observe(button));
    return () => observer.disconnect();
  }, [value, options.length]);

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={label}
      className={`pill-tabs pill-tabs-${look} ${className}`}
    >
      {pill && (
        <span
          className="pill-tabs-highlight"
          style={{ width: pill.width, translate: `${pill.left}px 0` }}
          aria-hidden="true"
        />
      )}
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
