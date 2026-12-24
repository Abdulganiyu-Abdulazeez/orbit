import { useCallback, useState } from 'react';

/** An on/off choice that is still there the next time the page opens. */
export function useStoredToggle(key: string, initial: boolean) {
  const [on, setOn] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === null ? initial : saved === '1';
    } catch {
      return initial;
    }
  });

  const set = useCallback(
    (next: boolean) => {
      setOn(next);
      try {
        localStorage.setItem(key, next ? '1' : '0');
      } catch {
        // Private browsing: the choice lasts until the page closes.
      }
    },
    [key],
  );

  return [on, set] as const;
}
