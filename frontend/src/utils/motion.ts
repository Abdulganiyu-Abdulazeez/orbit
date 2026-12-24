export const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The first part of a line, from 0 (just the start) to 1 (all of it), measured by length. */
export function sliceLine(coords: [number, number][], share: number): [number, number][] {
  if (share >= 1 || coords.length < 2) return coords;
  const lengths = coords
    .slice(1)
    .map(([x, y], i) => Math.hypot(x - coords[i][0], y - coords[i][1]));
  let left = lengths.reduce((a, b) => a + b, 0) * share;
  const out: [number, number][] = [coords[0]];
  for (let i = 0; i < lengths.length; i += 1) {
    const [x0, y0] = coords[i];
    const [x1, y1] = coords[i + 1];
    if (left <= lengths[i]) {
      const t = lengths[i] === 0 ? 0 : left / lengths[i];
      out.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
      return out;
    }
    out.push([x1, y1]);
    left -= lengths[i];
  }
  return out;
}
