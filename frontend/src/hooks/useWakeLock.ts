import { useEffect } from 'react';

/** Keeps the screen on while active: phones stop reporting their position once it goes dark. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let ended = false;
    const request = async () => {
      if (document.hidden) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (ended) void next.release();
        else lock = next;
      } catch {
        // Low battery or not allowed: directions still work, the screen just dims.
      }
    };
    void request();
    // The browser drops the lock whenever the page is hidden
    document.addEventListener('visibilitychange', request);
    return () => {
      ended = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, [active]);
}
