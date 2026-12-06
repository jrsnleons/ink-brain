// Pure geometry for turning a few strokes written in a text-box strip into a small PNG for the reader.
import type { Stroke } from "@/lib/ink/types";

/** Limits enforced by the server (src/lib/server/readPage.ts). */
export const MAX_EDGE = 2576;
export const MAX_TILES = 4784;
/** Blank margin kept around the ink, in source px, before scaling. */
export const CROP_MARGIN = 16;
/** Target maximum image height after scaling. */
export const MAX_LINE_HEIGHT = 200;

export interface CropPlan {
  /** Output image size in px (integers; the PNG must match exactly). */
  width: number;
  height: number;
  scale: number;
  /** Source-space point that maps to the output origin (before scaling). */
  originX: number;
  originY: number;
}

/** Bounds of the ink including half the pen width. Null when there are no points. */
export function inkBounds(strokes: ReadonlyArray<Stroke>): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of strokes) {
    const r = s.size / 2;
    for (const p of s.points) {
      if (p.x - r < minX) minX = p.x - r;
      if (p.y - r < minY) minY = p.y - r;
      if (p.x + r > maxX) maxX = p.x + r;
      if (p.y + r > maxY) maxY = p.y + r;
    }
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}

/** True when a width x height image passes the server's size checks. */
export function withinLimits(width: number, height: number): boolean {
  return (
    width >= 1 &&
    height >= 1 &&
    width <= MAX_EDGE &&
    height <= MAX_EDGE &&
    Math.ceil(width / 28) * Math.ceil(height / 28) <= MAX_TILES
  );
}

/**
 * Crop to the ink bounds plus a margin and scale down so the height is at most `maxHeight` and the
 * result is within the server limits. Never scales up. Returns null when there is nothing to draw.
 */
export function planCrop(
  strokes: ReadonlyArray<Stroke>,
  opts: { margin?: number; maxHeight?: number } = {},
): CropPlan | null {
  const b = inkBounds(strokes);
  if (!b) return null;
  const margin = opts.margin ?? CROP_MARGIN;
  const maxHeight = opts.maxHeight ?? MAX_LINE_HEIGHT;
  const srcW = b.maxX - b.minX + 2 * margin;
  const srcH = b.maxY - b.minY + 2 * margin;
  let scale = Math.min(1, maxHeight / srcH, MAX_EDGE / srcW);
  let width = Math.max(1, Math.round(srcW * scale));
  let height = Math.max(1, Math.round(srcH * scale));
  // Rounding can push a size a pixel over; shrink until the limits hold.
  for (let i = 0; i < 20 && !withinLimits(width, height); i++) {
    scale *= 0.95;
    width = Math.max(1, Math.round(srcW * scale));
    height = Math.max(1, Math.round(srcH * scale));
  }
  return { width, height, scale, originX: b.minX - margin, originY: b.minY - margin };
}

/** Move and scale strokes into the output space of a plan (point coordinates and pen size). */
export function transformStrokes(strokes: ReadonlyArray<Stroke>, plan: CropPlan): Stroke[] {
  return strokes.map((s) => ({
    ...s,
    size: Math.max(1.5, s.size * plan.scale),
    points: s.points.map((p) => ({ ...p, x: (p.x - plan.originX) * plan.scale, y: (p.y - plan.originY) * plan.scale })),
  }));
}
