import type { Stroke } from "./types";

export const ERASER_RADIUS = 12;

export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** True if the circle (x, y, radius) touches the stroke (its centre line widened by half its size). */
export function strokeHit(stroke: Stroke, x: number, y: number, radius: number): boolean {
  const r = radius + stroke.size / 2;
  const pts = stroke.points;
  if (pts.length === 0) return false;
  if (pts.length === 1) return Math.hypot(x - pts[0].x, y - pts[0].y) <= r;
  for (let i = 1; i < pts.length; i++) {
    if (distToSegment(x, y, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) <= r) return true;
  }
  return false;
}

/** Ids of strokes touched by the eraser at (x, y). */
export function hitStrokes(strokes: ReadonlyArray<Stroke>, x: number, y: number, radius = ERASER_RADIUS): string[] {
  return strokes.filter((s) => strokeHit(s, x, y, radius)).map((s) => s.id);
}

/** Like hitStrokes but sweeps from (x0,y0) to (x1,y1) so fast moves skip nothing. */
export function hitStrokesAlong(
  strokes: ReadonlyArray<Stroke>,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius = ERASER_RADIUS,
): string[] {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist / (radius / 2)));
  const ids = new Set<string>();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    for (const id of hitStrokes(strokes, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radius)) ids.add(id);
  }
  return [...ids];
}
