// Per-stroke caches (bounding box and Path2D outline), keyed by the stroke object.
// Strokes are treated as immutable once committed, so a WeakMap is enough.
import type { PaperId } from "@/lib/paper";
import {
  HIGHLIGHTER_ALPHA,
  HIGHLIGHTER_ALPHA_DARK,
  HIGHLIGHTER_DARK_LIGHTEN,
  getOutline,
  lighten,
  resolveColor,
} from "./render";
import type { Stroke } from "./types";

export type Bounds = { x: number; y: number; w: number; h: number };

const boundsCache = new WeakMap<Stroke, Bounds>();
const pathCache = new WeakMap<Stroke, Path2D>();

/** Page-unit box that covers the stroke including its width. */
export function strokeBounds(stroke: Stroke): Bounds {
  const hit = boundsCache.get(stroke);
  if (hit) return hit;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of stroke.points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  if (minX === Infinity) {
    minX = minY = maxX = maxY = 0;
  }
  // Pressure can widen a pen stroke up to about 1.5x its base size; add a little more for smoothing.
  const pad = stroke.size * 0.9 + 1;
  const b = { x: minX - pad, y: minY - pad, w: maxX - minX + 2 * pad, h: maxY - minY + 2 * pad };
  boundsCache.set(stroke, b);
  return b;
}

/** Union of the bounds of all strokes, or null when empty. */
export function strokesBounds(strokes: ReadonlyArray<Stroke>): Bounds | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of strokes) {
    if (s.points.length === 0) continue;
    const b = strokeBounds(s);
    if (b.x < x0) x0 = b.x;
    if (b.y < y0) y0 = b.y;
    if (b.x + b.w > x1) x1 = b.x + b.w;
    if (b.y + b.h > y1) y1 = b.y + b.h;
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
}

function outlineToPath(outline: number[][]): Path2D {
  const path = new Path2D();
  const n = outline.length;
  if (n === 0) return path;
  if (n < 3) {
    path.arc(outline[0][0], outline[0][1], 1, 0, Math.PI * 2);
    return path;
  }
  const mid = (a: number[], b: number[]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const [sx, sy] = mid(outline[n - 1], outline[0]);
  path.moveTo(sx, sy);
  for (let i = 0; i < n; i++) {
    const a = outline[i];
    const [mx, my] = mid(a, outline[(i + 1) % n]);
    path.quadraticCurveTo(a[0], a[1], mx, my);
  }
  path.closePath();
  return path;
}

export function strokePath(stroke: Stroke): Path2D {
  let p = pathCache.get(stroke);
  if (!p) {
    p = outlineToPath(getOutline(stroke));
    pathCache.set(stroke, p);
  }
  return p;
}

/** Same look as drawStroke, but with the cached outline. The ctx transform must map page units to pixels. */
export function drawStrokeCached(ctx: CanvasRenderingContext2D, stroke: Stroke, paper: PaperId, minWidth = 0): void {
  if (stroke.points.length === 0) return;
  const color = resolveColor(stroke.color, paper);
  if (stroke.tool === "highlighter") {
    ctx.save();
    if (paper === "black") {
      ctx.fillStyle = lighten(color, HIGHLIGHTER_DARK_LIGHTEN);
      ctx.globalAlpha = HIGHLIGHTER_ALPHA_DARK;
      ctx.globalCompositeOperation = "screen";
    } else {
      ctx.fillStyle = color;
      ctx.globalAlpha = HIGHLIGHTER_ALPHA;
      ctx.globalCompositeOperation = "multiply";
    }
    ctx.fill(strokePath(stroke));
    ctx.restore();
    return;
  }
  ctx.fillStyle = color;
  ctx.fill(strokePath(stroke));
  // Zoomed far out a fine line would vanish: add a hairline of `minWidth` page units around the outline.
  if (minWidth > stroke.size * 0.5) {
    ctx.strokeStyle = color;
    ctx.lineWidth = minWidth;
    ctx.lineJoin = "round";
    ctx.stroke(strokePath(stroke));
  }
}
