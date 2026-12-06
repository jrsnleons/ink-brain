import { getStroke } from "perfect-freehand";
import type { Stroke } from "./types";

export const HIGHLIGHTER_ALPHA = 0.35;
/** Pen base sizes (page units) for the three toolbar steps. */
export const PEN_SIZES = [3, 5, 8] as const;
/** Highlighter widths (page units) for the three toolbar steps. */
export const HIGHLIGHTER_SIZES = [11, 18, 28] as const;

/** Mouse and touch report a constant 0.5; treat that as "no real pressure". */
export function hasRealPressure(points: ReadonlyArray<{ pressure: number }>): boolean {
  return points.some((p) => p.pressure !== 0.5);
}

/** Outline polygon of a stroke (page units) from perfect-freehand. */
export function getOutline(stroke: Stroke): number[][] {
  const pts = stroke.points.map((p) => [p.x, p.y, p.pressure]);
  if (stroke.tool === "highlighter") {
    return getStroke(pts, {
      size: stroke.size,
      thinning: 0,
      smoothing: 0.5,
      streamline: 0.4,
      simulatePressure: false,
    });
  }
  return getStroke(pts, {
    size: stroke.size,
    thinning: 0.6,
    smoothing: 0.5,
    streamline: 0.4,
    simulatePressure: !hasRealPressure(stroke.points),
  });
}

/** Add the outline as one closed, smoothed path (no stroking, one fill). */
export function traceOutline(ctx: CanvasRenderingContext2D, outline: number[][]): void {
  const n = outline.length;
  if (n === 0) return;
  ctx.beginPath();
  if (n < 3) {
    ctx.arc(outline[0][0], outline[0][1], 1, 0, Math.PI * 2);
    return;
  }
  const mid = (a: number[], b: number[]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const [sx, sy] = mid(outline[n - 1], outline[0]);
  ctx.moveTo(sx, sy);
  for (let i = 0; i < n; i++) {
    const a = outline[i];
    const [mx, my] = mid(a, outline[(i + 1) % n]);
    ctx.quadraticCurveTo(a[0], a[1], mx, my);
  }
  ctx.closePath();
}

export interface DrawOpts {
  /** True on the black paper: highlighter uses additive blending there. */
  dark: boolean;
}

/** Draw one stroke. The ctx transform must already map page units to pixels. */
export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, opts: DrawOpts): void {
  if (stroke.points.length === 0) return;
  ctx.save();
  ctx.fillStyle = stroke.color;
  if (stroke.tool === "highlighter") {
    ctx.globalAlpha = HIGHLIGHTER_ALPHA;
    ctx.globalCompositeOperation = opts.dark ? "lighter" : "multiply";
  }
  traceOutline(ctx, getOutline(stroke));
  ctx.fill();
  ctx.restore();
}

export function drawStrokes(ctx: CanvasRenderingContext2D, strokes: ReadonlyArray<Stroke>, opts: DrawOpts): void {
  for (const s of strokes) drawStroke(ctx, s, opts);
}
