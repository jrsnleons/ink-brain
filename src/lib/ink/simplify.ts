import type { InkPoint, SmoothLevel } from "./types";

/** Drop points closer than `minDist` to the previous kept point; always keeps first and last. */
export function simplifyPoints(points: InkPoint[], minDist = 0.5): InkPoint[] {
  if (points.length <= 2) return points.slice();
  const out: InkPoint[] = [points[0]];
  let last = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    if (Math.hypot(p.x - last.x, p.y - last.y) >= minDist) {
      out.push(p);
      last = p;
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Thinning on commit: Off keeps every point except exact duplicates; other levels keep the usual 0.5 units. */
export function simplifyForLevel(points: InkPoint[], level: SmoothLevel): InkPoint[] {
  return simplifyPoints(points, level === 0 ? 0.05 : 0.5);
}
