import type { InkPoint, Stroke } from "./types";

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

// ---------------------------------------------------------------------------
// Area (partial) eraser: cut the stroke where the eraser circle passes.
// ---------------------------------------------------------------------------

/** Pieces shorter than this (page units, centre line) are dropped: they would be invisible crumbs. */
const MIN_PIECE = 0.6;

function lerpPoint(a: InkPoint, b: InkPoint, t: number): InkPoint {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    pressure: a.pressure + (b.pressure - a.pressure) * t,
    t: Math.round(a.t + (b.t - a.t) * t),
  };
}

/** The parameter interval [t1, t2] of segment a-b that lies inside the circle, or null. */
function insideInterval(a: InkPoint, b: InkPoint, cx: number, cy: number, r: number): [number, number] | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const fx = a.x - cx;
  const fy = a.y - cy;
  const A = dx * dx + dy * dy;
  if (A === 0) return fx * fx + fy * fy <= r * r ? [0, 1] : null;
  const B = 2 * (fx * dx + fy * dy);
  const C = fx * fx + fy * fy - r * r;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return null;
  const root = Math.sqrt(disc);
  const t1 = (-B - root) / (2 * A);
  const t2 = (-B + root) / (2 * A);
  if (t2 < 0 || t1 > 1) return null;
  return [Math.max(0, t1), Math.min(1, t2)];
}

function pathLength(pts: InkPoint[]): number {
  let n = 0;
  for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return n;
}

/**
 * Remove the part of a stroke inside the circle (cx, cy, r). Returns the surviving runs of points
 * (possibly none, one, or several), cut exactly at the circle edge.
 */
export function cutPointsByCircle(points: ReadonlyArray<InkPoint>, cx: number, cy: number, r: number): InkPoint[][] {
  if (points.length === 0) return [];
  if (points.length === 1) return Math.hypot(points[0].x - cx, points[0].y - cy) <= r ? [] : [[points[0]]];
  const runs: InkPoint[][] = [];
  let run: InkPoint[] = [];
  const flush = () => {
    if (run.length) runs.push(run);
    run = [];
  };
  const inside = (p: InkPoint) => (p.x - cx) ** 2 + (p.y - cy) ** 2 <= r * r;
  if (!inside(points[0])) run.push(points[0]);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const iv = insideInterval(a, b, cx, cy, r);
    if (!iv) {
      if (run.length === 0) run.push(a);
      run.push(b);
      continue;
    }
    const [t1, t2] = iv;
    if (t1 > 0) {
      if (run.length === 0) run.push(a);
      run.push(lerpPoint(a, b, t1));
    }
    flush();
    if (t2 < 1) {
      run.push(lerpPoint(a, b, t2));
      run.push(b);
    }
  }
  flush();
  return runs;
}

export interface AreaEraseResult {
  strokes: Stroke[];
  changed: boolean;
}

/**
 * Erase a circle of radius `r` at (x, y) from every stroke it touches. A stroke cut in the middle becomes two
 * (the first keeps the id, the others get new ones); cut at an end it just gets shorter; wiped out it is removed.
 * Stroke order is kept and untouched strokes are the same objects (so callers can compare by identity).
 */
export function eraseAreaAt(
  strokes: ReadonlyArray<Stroke>,
  x: number,
  y: number,
  r: number,
  newId: () => string = () => crypto.randomUUID(),
): AreaEraseResult {
  let changed = false;
  const out: Stroke[] = [];
  for (const s of strokes) {
    if (!strokeHit(s, x, y, r)) {
      out.push(s);
      continue;
    }
    const runs = cutPointsByCircle(s.points, x, y, r).filter((run) => run.length >= 2 && pathLength(run) >= MIN_PIECE);
    // Touched only by the stroke's width, not its centre line: nothing to cut.
    const whole = runs.length === 1 && runs[0].length === s.points.length && runs[0][0] === s.points[0];
    if (whole) {
      out.push(s);
      continue;
    }
    changed = true;
    runs.forEach((run, i) => out.push({ ...s, id: i === 0 ? s.id : newId(), points: run }));
  }
  return { strokes: changed ? out : (strokes as Stroke[]), changed };
}

/** Like eraseAreaAt, but sweeps from (x0,y0) to (x1,y1) so fast moves leave no gaps. */
export function eraseAreaAlong(
  strokes: ReadonlyArray<Stroke>,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  newId?: () => string,
): AreaEraseResult {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist / Math.max(1, r / 2)));
  let cur: ReadonlyArray<Stroke> = strokes;
  let changed = false;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const res = eraseAreaAt(cur, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, newId);
    if (res.changed) {
      cur = res.strokes;
      changed = true;
    }
  }
  return { strokes: changed ? (cur as Stroke[]) : (strokes as Stroke[]), changed };
}
