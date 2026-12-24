import type { Map as MapLibreMap } from 'maplibre-gl';

/** Wheel events closer together than this belong to the same swipe. */
const GESTURE_GAP_MS = 180;

/**
 * Two fingers on a trackpad move the map, as they scroll a page. Pinching still zooms, and so
 * does the wheel of a mouse. Browsers report all three as "wheel", so the first event of each
 * gesture decides: a mouse wheel moves in whole notches (multiples of 120), fingers do not.
 */
export function enableTrackpadPan(map: MapLibreMap, onPan: () => void): () => void {
  const el = map.getContainer();
  let lastAt = 0;
  let isTrackpad = false;

  const onWheel = (e: WheelEvent) => {
    if (e.ctrlKey || e.metaKey) return; // Pinch
    const now = performance.now();
    if (now - lastAt > GESTURE_GAP_MS) {
      const notches = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY ?? 0;
      const isMouse =
        e.deltaMode !== 0 || (e.deltaX === 0 && notches !== 0 && Math.abs(notches) % 120 === 0);
      isTrackpad = !isMouse;
    } else if (e.deltaX !== 0) {
      isTrackpad = true;
    }
    lastAt = now;
    if (!isTrackpad) return;
    e.preventDefault();
    e.stopPropagation();
    onPan();
    map.panBy([e.deltaX, e.deltaY], { duration: 0 });
  };

  // Capture, so this runs before MapLibre's own wheel zoom
  el.addEventListener('wheel', onWheel, { capture: true, passive: false });
  return () => el.removeEventListener('wheel', onWheel, { capture: true });
}
