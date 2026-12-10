// Lasso selection helpers (pure, page units): which strokes a freehand loop selects, and the edits on a selection.
import type { Bounds } from "./cache";
import type { Stroke } from "./types";

export type Pt = readonly [number, number];

/** Even-odd point in polygon test. */
export function pointInPolygon(x: number, y: number, poly: ReadonlyArray<Pt>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** A loop needs at least 3 points and some area to select anything. */
export function polygonArea(poly: ReadonlyArray<Pt>): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return Math.abs(a) / 2;
}

/** Fraction of a stroke's sample points (its points and segment midpoints) inside the loop. */
export function insideFraction(stroke: Stroke, poly: ReadonlyArray<Pt>): number {
  const pts = stroke.points;
  if (pts.length === 0) return 0;
  let total = 0;
  let inside = 0;
  for (let i = 0; i < pts.length; i++) {
    total++;
    if (pointInPolygon(pts[i].x, pts[i].y, poly)) inside++;
    if (i > 0) {
      total++;
      if (pointInPolygon((pts[i].x + pts[i - 1].x) / 2, (pts[i].y + pts[i - 1].y) / 2, poly)) inside++;
    }
  }
  return inside / total;
}

/** Ids of strokes whose points are mostly (default at least 60%) inside the loop. */
export function selectStrokesInLasso(strokes: ReadonlyArray<Stroke>, poly: ReadonlyArray<Pt>, minFraction = 0.6): string[] {
  if (poly.length < 3 || polygonArea(poly) < 25) return [];
  return strokes.filter((s) => insideFraction(s, poly) >= minFraction).map((s) => s.id);
}

export function selectionBounds(strokes: ReadonlyArray<Stroke>, ids: ReadonlySet<string>): Bounds | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of strokes) {
    if (!ids.has(s.id)) continue;
    const pad = s.size / 2;
    for (const p of s.points) {
      x0 = Math.min(x0, p.x - pad);
      y0 = Math.min(y0, p.y - pad);
      x1 = Math.max(x1, p.x + pad);
      y1 = Math.max(y1, p.y + pad);
    }
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

export function translateStrokes(strokes: ReadonlyArray<Stroke>, ids: ReadonlySet<string>, dx: number, dy: number): Stroke[] {
  if (dx === 0 && dy === 0) return strokes as Stroke[];
  return strokes.map((s) => (ids.has(s.id) ? { ...s, points: s.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) } : s));
}

export function recolorStrokes(strokes: ReadonlyArray<Stroke>, ids: ReadonlySet<string>, color: string): Stroke[] {
  return strokes.map((s) => (ids.has(s.id) ? { ...s, color } : s));
}

export function deleteStrokes(strokes: ReadonlyArray<Stroke>, ids: ReadonlySet<string>): Stroke[] {
  return strokes.filter((s) => !ids.has(s.id));
}

/** Copies of the selected strokes (fresh ids, moved by dx, dy), in their original order. */
export function cloneStrokes(
  strokes: ReadonlyArray<Stroke>,
  ids: ReadonlySet<string>,
  dx: number,
  dy: number,
  newId: () => string = () => crypto.randomUUID(),
): Stroke[] {
  return strokes
    .filter((s) => ids.has(s.id))
    .map((s) => ({ ...s, id: newId(), points: s.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) }));
}
