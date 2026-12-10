import { getStroke } from "perfect-freehand";
import { PAPERS, type PaperId } from "@/lib/paper";
import { DEFAULT_SMOOTH, type SmoothLevel, type Stroke } from "./types";

/** perfect-freehand streamline / smoothing per level. Medium (2) is the look strokes always had. */
export const SMOOTH_OPTIONS: Record<SmoothLevel, { streamline: number; smoothing: number }> = {
  // Off: no streamline lag; a little smoothing only so the outline polygon has no artefacts.
  0: { streamline: 0, smoothing: 0.15 },
  1: { streamline: 0.2, smoothing: 0.3 },
  2: { streamline: 0.4, smoothing: 0.5 },
  3: { streamline: 0.7, smoothing: 0.8 },
};

/** The stroke's own level (missing = Medium). */
export function smoothLevelOf(stroke: Pick<Stroke, "smooth">): SmoothLevel {
  const v = stroke.smooth;
  return v === 0 || v === 1 || v === 2 || v === 3 ? v : DEFAULT_SMOOTH;
}

/** Colour tokens stored in strokes; resolved against the note's paper at draw time. */
export const INK_TOKEN = "ink";
export const ACCENT_TOKEN = "accent";

/** Resolve a stored stroke colour: "ink" and "accent" follow the paper, anything else is literal. */
export function resolveColor(color: string, paper: PaperId): string {
  if (color === INK_TOKEN) return PAPERS[paper].ink;
  if (color === ACCENT_TOKEN) return PAPERS[paper].accent;
  return color;
}

/** Mix a #rrggbb colour toward white by `amount` (0..1). Other formats pass through. */
export function lighten(color: string, amount: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m) return color;
  const n = parseInt(m[1], 16);
  const ch = (v: number) => Math.round(v + (255 - v) * amount);
  return `rgb(${ch((n >> 16) & 255)}, ${ch((n >> 8) & 255)}, ${ch(n & 255)})`;
}

/** Highlighter on light papers: translucent multiply. */
export const HIGHLIGHTER_ALPHA = 0.35;
/** Highlighter on black paper: stronger, lightened, screen-blended so it still reads as a marker. */
export const HIGHLIGHTER_ALPHA_DARK = 0.7;
export const HIGHLIGHTER_DARK_LIGHTEN = 0.3;
/** Pen base sizes (page units) of the old five-step toolbar. Kept for callers that still pass a size step; the slider supersedes them. */
export const PEN_SIZES = [1, 1.6, 2.4, 3.6, 5.5] as const;
/** Index of the default pen size (1.6). */
export const DEFAULT_PEN_STEP = 1;
export const PEN_SIZE_LABELS = ["Extra fine", "Fine", "Medium", "Bold", "Extra bold"] as const;
/** Highlighter widths (page units) for the three toolbar steps. */
export const HIGHLIGHTER_SIZES = [11, 18, 28] as const;

/** Mouse and touch report a constant 0.5; treat that as "no real pressure". */
export function hasRealPressure(points: ReadonlyArray<{ pressure: number }>): boolean {
  return points.some((p) => p.pressure !== 0.5);
}

/** Outline polygon of a stroke (page units) from perfect-freehand. */
export function getOutline(stroke: Stroke): number[][] {
  const pts = stroke.points.map((p) => [p.x, p.y, p.pressure]);
  const sm = SMOOTH_OPTIONS[smoothLevelOf(stroke)];
  if (stroke.tool === "highlighter") {
    return getStroke(pts, {
      size: stroke.size,
      thinning: 0,
      smoothing: sm.smoothing,
      streamline: sm.streamline,
      simulatePressure: false,
    });
  }
  // Fine pens thin less so light pressure does not make the line vanish (about 0.5 units at the lightest).
  // Below 1 unit (only the slider reaches there) thinning drops further, so 0.6 still leaves ~0.5 at light pressure.
  return getStroke(pts, {
    size: Math.max(stroke.size, 0.6),
    thinning: stroke.size < 1 ? 0.25 : stroke.size < 3 ? 0.5 : 0.6,
    smoothing: sm.smoothing,
    streamline: sm.streamline,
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
  /** The note's paper: resolves colour tokens and picks the highlighter blend. */
  paper: PaperId;
}

/** Draw one stroke. The ctx transform must already map page units to pixels. */
export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, opts: DrawOpts): void {
  if (stroke.points.length === 0) return;
  ctx.save();
  const color = resolveColor(stroke.color, opts.paper);
  if (stroke.tool === "highlighter") {
    if (opts.paper === "black") {
      ctx.fillStyle = lighten(color, HIGHLIGHTER_DARK_LIGHTEN);
      ctx.globalAlpha = HIGHLIGHTER_ALPHA_DARK;
      ctx.globalCompositeOperation = "screen";
    } else {
      ctx.fillStyle = color;
      ctx.globalAlpha = HIGHLIGHTER_ALPHA;
      ctx.globalCompositeOperation = "multiply";
    }
  } else {
    ctx.fillStyle = color;
  }
  traceOutline(ctx, getOutline(stroke));
  ctx.fill();
  ctx.restore();
}

export function drawStrokes(ctx: CanvasRenderingContext2D, strokes: ReadonlyArray<Stroke>, opts: DrawOpts): void {
  for (const s of strokes) drawStroke(ctx, s, opts);
}
