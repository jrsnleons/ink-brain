// Pure viewport math. A Viewport is display-only: it never changes stroke data.
//
//   x, y      the page (world) point shown at the centre of the view
//   scale     screen px per page unit (callers may use a relative scale; see unit())
//   rotation  degrees, clockwise on screen
//
//   screen = centre + scale * R(rotation) * (page - (x, y))
import type { Viewport } from "@/lib/ink/types";

export type Vec = readonly [number, number];
export type Size = { w: number; h: number };

export const PAGE_SCALE_RANGE = { min: 0.5, max: 4 } as const;
export const FREEFORM_SCALE_RANGE = { min: 0.1, max: 6 } as const;
export const SNAP_DEGREES = 4;

const RAD = Math.PI / 180;

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function clampScale(scale: number, min: number, max: number): number {
  return clamp(scale, min, max);
}

/** Normalise an angle to (-180, 180]. */
export function normalizeDeg(deg: number): number {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

/** Snap to 0/90/180/270 when within `tolerance` degrees; otherwise return the angle unchanged (normalised). */
export function snapRotation(deg: number, tolerance = SNAP_DEGREES): number {
  const d = normalizeDeg(deg);
  for (const target of [0, 90, 180, -90, -180]) {
    if (Math.abs(d - target) <= tolerance) return target === -180 ? 180 : target;
  }
  return d;
}

export function screenToPage(v: Viewport, size: Size, sx: number, sy: number): [number, number] {
  const k = v.scale;
  const r = v.rotation * RAD;
  const dx = sx - size.w / 2;
  const dy = sy - size.h / 2;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  // inverse rotation
  return [v.x + (dx * cos + dy * sin) / k, v.y + (-dx * sin + dy * cos) / k];
}

export function pageToScreen(v: Viewport, size: Size, px: number, py: number): [number, number] {
  const k = v.scale;
  const r = v.rotation * RAD;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const dx = (px - v.x) * k;
  const dy = (py - v.y) * k;
  return [size.w / 2 + dx * cos - dy * sin, size.h / 2 + dx * sin + dy * cos];
}

/** CSS matrix(a,b,c,d,e,f) (origin 0 0) that maps page units to screen px. */
export function pageMatrix(v: Viewport, size: Size): [number, number, number, number, number, number] {
  const k = v.scale;
  const r = v.rotation * RAD;
  const cos = Math.cos(r) * k;
  const sin = Math.sin(r) * k;
  return [cos, sin, -sin, cos, size.w / 2 - (cos * v.x - sin * v.y), size.h / 2 - (sin * v.x + cos * v.y)];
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
  allowRotate: boolean;
  /** Snap the rotation to 0/90/180/270 within ±4°. Default true. */
  snap?: boolean;
}

/**
 * Two-finger gesture. `start` and `cur` are the screen positions of the same two pointers.
 * The page points that were under the fingers at the start stay under them (pan + pinch + twist at once).
 * Scale and rotation are clamped/snapped, and the pan then follows the midpoint of the fingers.
 */
export function solveGesture(v0: Viewport, size: Size, start: Pair, cur: Pair, opts: GestureOpts): Viewport {
  const d0x = start.b[0] - start.a[0];
  const d0y = start.b[1] - start.a[1];
  const d1x = cur.b[0] - cur.a[0];
  const d1y = cur.b[1] - cur.a[1];
  const len0 = Math.hypot(d0x, d0y) || 1;
  const len1 = Math.hypot(d1x, d1y) || 1;
  const scale = clampScale(v0.scale * (len1 / len0), opts.minScale, opts.maxScale);
  let rotation = v0.rotation;
  if (opts.allowRotate) {
    const twist = (Math.atan2(d1y, d1x) - Math.atan2(d0y, d0x)) / RAD;
    rotation = normalizeDeg(v0.rotation + twist);
    if (opts.snap !== false) rotation = snapRotation(rotation);
  }
  // Page point under the start midpoint must end up under the current midpoint.
  const m0: Vec = [(start.a[0] + start.b[0]) / 2, (start.a[1] + start.b[1]) / 2];
  const m1: Vec = [(cur.a[0] + cur.b[0]) / 2, (cur.a[1] + cur.b[1]) / 2];
  const [px, py] = screenToPage(v0, size, m0[0], m0[1]);
  return anchorAt({ x: 0, y: 0, scale, rotation }, size, px, py, m1[0], m1[1]);
}

/** Viewport (with the given scale/rotation) that puts page point (px,py) at screen point (sx,sy). */
export function anchorAt(v: Viewport, size: Size, px: number, py: number, sx: number, sy: number): Viewport {
  const [cx, cy] = screenToPage({ ...v, x: 0, y: 0 }, size, sx, sy);
  return { ...v, x: px - cx, y: py - cy };
}

/** Pan by a screen-space delta (finger or wheel moved by dx, dy px). */
export function panByScreen(v: Viewport, dx: number, dy: number): Viewport {
  const r = v.rotation * RAD;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return { ...v, x: v.x - (dx * cos + dy * sin) / v.scale, y: v.y - (-dx * sin + dy * cos) / v.scale };
}

/** Zoom by `factor` keeping the page point under screen (sx, sy) fixed. */
export function zoomAt(v: Viewport, size: Size, factor: number, sx: number, sy: number, min: number, max: number): Viewport {
  const scale = clampScale(v.scale * factor, min, max);
  const [px, py] = screenToPage(v, size, sx, sy);
  return anchorAt({ ...v, scale }, size, px, py, sx, sy);
}

/** Rotate by `deg` around screen point (sx, sy) (default: the view centre). */
export function rotateAt(v: Viewport, size: Size, deg: number, sx = size.w / 2, sy = size.h / 2): Viewport {
  const rotation = normalizeDeg(v.rotation + deg);
  const [px, py] = screenToPage(v, size, sx, sy);
  return anchorAt({ ...v, rotation }, size, px, py, sx, sy);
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

/** Viewport that shows `box` (page units) entirely, rotation as given, scale clamped. */
export function fitRect(size: Size, box: Rect, min: number, max: number, margin = 48, rotation = 0): Viewport {
  const r = rotation * RAD;
  const cos = Math.abs(Math.cos(r));
  const sin = Math.abs(Math.sin(r));
  const bw = box.w * cos + box.h * sin;
  const bh = box.w * sin + box.h * cos;
  const scale = clampScale(Math.min((size.w - 2 * margin) / Math.max(1, bw), (size.h - 2 * margin) / Math.max(1, bh)), min, max);
  return { x: box.x + box.w / 2, y: box.y + box.h / 2, scale, rotation };
}

export function sameViewport(a: Viewport, b: Viewport, eps = 1e-6): boolean {
  return (
    Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps && Math.abs(a.scale - b.scale) < eps && Math.abs(a.rotation - b.rotation) < eps
  );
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

export function parseViewport(raw: unknown): Viewport | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const { x, y, scale, rotation } = o;
  if (![x, y, scale, rotation].every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  if ((scale as number) <= 0) return null;
  return { x: x as number, y: y as number, scale: scale as number, rotation: rotation as number };
}
