import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../utils/motion';

/** Moves from the last shown number to the new one, so a changed reading is noticed. */
export function useCountUp(target: number, durationMs = 900): number {
  const [value, setValue] = useState(0);
  const shown = useRef(0);

  useEffect(() => {
    const from = shown.current;
    const duration = prefersReducedMotion() ? 0 : durationMs;
    const startedAt = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = duration === 0 ? 1 : Math.min(1, Math.max(0, now - startedAt) / duration);
      shown.current = from + (target - from) * (1 - (1 - t) ** 3);
      setValue(shown.current);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);

  return value;
}
