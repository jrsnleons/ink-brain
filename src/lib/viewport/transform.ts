// Pure viewport math. A Viewport is display-only: it never changes stroke data.
//
//   x, y      the page (world) point shown at the centre of the view
//   scale     screen px per page unit (callers may use a relative scale)
//   rotation  kept in the type for old saved views; it is always 0 (the canvas does not rotate)
//
//   screen = centre + scale * (page - (x, y))
import type { Viewport } from "@/lib/ink/types";

export type Vec = readonly [number, number];
export type Size = { w: number; h: number };

export const PAGE_SCALE_RANGE = { min: 0.5, max: 4 } as const;
export const FREEFORM_SCALE_RANGE = { min: 0.1, max: 6 } as const;

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function clampScale(scale: number, min: number, max: number): number {
  return clamp(scale, min, max);
}

export function screenToPage(v: Viewport, size: Size, sx: number, sy: number): [number, number] {
  return [v.x + (sx - size.w / 2) / v.scale, v.y + (sy - size.h / 2) / v.scale];
}

export function pageToScreen(v: Viewport, size: Size, px: number, py: number): [number, number] {
  return [size.w / 2 + (px - v.x) * v.scale, size.h / 2 + (py - v.y) * v.scale];
}

/** CSS matrix(a,b,c,d,e,f) (origin 0 0) that maps page units to screen px. */
export function pageMatrix(v: Viewport, size: Size): [number, number, number, number, number, number] {
  const k = v.scale;
  return [k, 0, 0, k, size.w / 2 - k * v.x, size.h / 2 - k * v.y];
}

/** The four corners of the view, in page units (clockwise from the screen's top-left). */
export function viewCorners(v: Viewport, size: Size): Array<[number, number]> {
  return [
    screenToPage(v, size, 0, 0),
    screenToPage(v, size, size.w, 0),
    screenToPage(v, size, size.w, size.h),
    screenToPage(v, size, 0, size.h),
  ];
}

export type Rect = { x: number; y: number; w: number; h: number };

/** Axis-aligned page-space box covering the visible area (used to cull strokes). */
export function viewBounds(v: Viewport, size: Size, pad = 0): Rect {
  const c = viewCorners(v, size);
  const xs = c.map((p) => p[0]);
  const ys = c.map((p) => p[1]);
  const x = Math.min(...xs) - pad;
  const y = Math.min(...ys) - pad;
  return { x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y };
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
}

export type Pair = { a: Vec; b: Vec };

export interface GestureOpts {
  minScale: number;
  maxScale: number;
}

/**
 * Two-finger gesture. `start` and `cur` are the screen positions of the same two pointers.
 * Pinch changes the scale (clamped) and the pan follows the midpoint of the fingers, so the page point
 * that was under the start midpoint ends up under the current midpoint. Twisting the fingers does nothing.
 */
export function solveGesture(v0: Viewport, size: Size, start: Pair, cur: Pair, opts: GestureOpts): Viewport {
  const len0 = Math.hypot(start.b[0] - start.a[0], start.b[1] - start.a[1]) || 1;
  const len1 = Math.hypot(cur.b[0] - cur.a[0], cur.b[1] - cur.a[1]) || 1;
  const scale = clampScale(v0.scale * (len1 / len0), opts.minScale, opts.maxScale);
  const m0: Vec = [(start.a[0] + start.b[0]) / 2, (start.a[1] + start.b[1]) / 2];
  const m1: Vec = [(cur.a[0] + cur.b[0]) / 2, (cur.a[1] + cur.b[1]) / 2];
  const [px, py] = screenToPage(v0, size, m0[0], m0[1]);
  return anchorAt({ x: 0, y: 0, scale, rotation: 0 }, size, px, py, m1[0], m1[1]);
}

/** Viewport (with the given scale) that puts page point (px,py) at screen point (sx,sy). */
export function anchorAt(v: Viewport, size: Size, px: number, py: number, sx: number, sy: number): Viewport {
  const [cx, cy] = screenToPage({ ...v, x: 0, y: 0 }, size, sx, sy);
  return { ...v, x: px - cx, y: py - cy };
}

/** Pan by a screen-space delta (finger or wheel moved by dx, dy px). */
export function panByScreen(v: Viewport, dx: number, dy: number): Viewport {
  return { ...v, x: v.x - dx / v.scale, y: v.y - dy / v.scale };
}

/** Zoom by `factor` keeping the page point under screen (sx, sy) fixed. */
export function zoomAt(v: Viewport, size: Size, factor: number, sx: number, sy: number, min: number, max: number): Viewport {
  const scale = clampScale(v.scale * factor, min, max);
  const [px, py] = screenToPage(v, size, sx, sy);
  return anchorAt({ ...v, scale }, size, px, py, sx, sy);
}

/**
 * Viewport that fits the content width into the view (with a side margin, and an optional cap on the
 * displayed width) with the content's top edge near the top of the view and rotation 0. `scale` is an
 * absolute screen px per page unit; the content is centred horizontally.
 */
export function fitWidth(size: Size, contentWidth: number, opts: { margin?: number; maxWidth?: number; top?: number } = {}): Viewport {
  const margin = opts.margin ?? 12;
  const avail = Math.max(50, Math.min(size.w - 2 * margin, opts.maxWidth ?? Infinity));
  const scale = avail / contentWidth;
  const top = opts.top ?? 0;
  return { x: contentWidth / 2, y: top + size.h / 2 / scale - margin / scale, scale, rotation: 0 };
}

/** Viewport that shows `box` (page units) entirely, scale clamped. */
export function fitRect(size: Size, box: Rect, min: number, max: number, margin = 48): Viewport {
  const scale = clampScale(Math.min((size.w - 2 * margin) / Math.max(1, box.w), (size.h - 2 * margin) / Math.max(1, box.h)), min, max);
  return { x: box.x + box.w / 2, y: box.y + box.h / 2, scale, rotation: 0 };
}

export function sameViewport(a: Viewport, b: Viewport, eps = 1e-6): boolean {
  return Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps && Math.abs(a.scale - b.scale) < eps;
}

/**
 * CSS matrix that carries something rendered with viewport `from` onto the screen as if rendered with `to`
 * (used to keep a cached bitmap moving while a gesture is running).
 */
export function deltaMatrix(from: Viewport, to: Viewport, size: Size): [number, number, number, number, number, number] {
  const [a1, b1, c1, d1, e1, f1] = pageMatrix(from, size);
  const [a2, b2, c2, d2, e2, f2] = pageMatrix(to, size);
  // delta = M_to * inverse(M_from)
  const det = a1 * d1 - b1 * c1;
  const ia = d1 / det;
  const ib = -b1 / det;
  const ic = -c1 / det;
  const id = a1 / det;
  const ie = (c1 * f1 - d1 * e1) / det;
  const iff = (b1 * e1 - a1 * f1) / det;
  return [
    a2 * ia + c2 * ib,
    b2 * ia + d2 * ib,
    a2 * ic + c2 * id,
    b2 * ic + d2 * id,
    a2 * ie + c2 * iff + e2,
    b2 * ie + d2 * iff + f2,
  ];
}

/** Read a saved view. Old saves may carry a rotation; it is ignored (the canvas no longer rotates). */
export function parseViewport(raw: unknown): Viewport | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const { x, y, scale } = o;
  if (![x, y, scale].every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  if ((scale as number) <= 0) return null;
  return { x: x as number, y: y as number, scale: scale as number, rotation: 0 };
}
