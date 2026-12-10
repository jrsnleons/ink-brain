// Long journal entries: one tall page that grows as you write, and how such a page is read by the AI in slices.
// Pure helpers (no browser or store access) so the maths is unit tested.
import type { BBox } from "@/lib/data/types";
import { PAGE_HEIGHT, PAGE_WIDTH, type Stroke } from "@/lib/ink/types";

/** A stroke that ends within this many units of the page bottom makes the page longer. */
export const GROW_MARGIN = 600;
/** How much longer the page gets each time. */
export const GROW_STEP = PAGE_HEIGHT;

/** A new journal entry (or any journal with a single page) is one growing page; older multi-page ones stay stacked. */
export function isLongJournal(noteType: string, pageCount: number): boolean {
  return noteType === "journal" && pageCount <= 1;
}

/**
 * The page height after a stroke whose lowest point is `maxY`. Grows by GROW_STEP until that point is at least
 * GROW_MARGIN above the bottom; never shrinks.
 */
export function grownHeight(height: number, maxY: number): number {
  let h = Math.max(height, PAGE_HEIGHT);
  let guard = 0;
  while (maxY > h - GROW_MARGIN && guard++ < 1000) h += GROW_STEP;
  return h;
}

export function strokesMaxY(strokes: ReadonlyArray<Pick<Stroke, "points">>): number {
  let m = 0;
  for (const s of strokes) for (const p of s.points) if (p.y > m) m = p.y;
  return m;
}

// ---------------------------------------------------------------------------
// Reading a tall page in slices
// ---------------------------------------------------------------------------

/** Each slice is a 1000 x 1414 unit window, the size of a normal page (within the AI image limits). */
export const SLICE_HEIGHT = PAGE_HEIGHT;
/** Neighbouring slices share this many units, so a line cut by one edge is whole in the next. */
export const SLICE_OVERLAP = 120;
const SLICE_STEP = SLICE_HEIGHT - SLICE_OVERLAP;

export type Slice = { y0: number; y1: number };

/** Vertical extent of one stroke. */
export type Span = { minY: number; maxY: number };

export function strokeSpan(s: Pick<Stroke, "points">): Span | null {
  if (s.points.length === 0) return null;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of s.points) {
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minY, maxY };
}

/**
 * Windows from the top of the page down that contain ink. Windows start every SLICE_STEP units. Each window "owns"
 * the band from the middle of its overlap with the window above to the middle of its overlap with the window below
 * (the same split mergeSliceBlocks uses); a window is read only when some ink reaches into its band.
 */
export function planSlices(spans: ReadonlyArray<Span>): Slice[] {
  if (spans.length === 0) return [];
  const lowest = Math.max(...spans.map((s) => s.maxY));
  const out: Slice[] = [];
  for (let k = 0; k * SLICE_STEP <= lowest; k++) {
    const y0 = k * SLICE_STEP;
    const y1 = y0 + SLICE_HEIGHT;
    const own0 = k === 0 ? -Infinity : y0 + SLICE_OVERLAP / 2;
    const own1 = (k + 1) * SLICE_STEP <= lowest ? y1 - SLICE_OVERLAP / 2 : Infinity;
    if (spans.some((s) => s.maxY > own0 && s.minY < own1)) out.push({ y0, y1 });
  }
  return out;
}

/** The strokes touching a slice, moved so the slice's top is y = 0. */
export function sliceStrokes(strokes: ReadonlyArray<Stroke>, slice: Slice): Stroke[] {
  const out: Stroke[] = [];
  for (const s of strokes) {
    const span = strokeSpan(s);
    if (!span || span.maxY < slice.y0 || span.minY > slice.y1) continue;
    out.push({ ...s, points: s.points.map((p) => ({ ...p, y: p.y - slice.y0 })) });
  }
  return out;
}

export function offsetBBox(b: BBox, dy: number): BBox {
  return { ...b, y: b.y + dy };
}

/**
 * Combine what the reader returned for each slice into one list in reading order, in page units.
 * Boxes come back relative to their slice, so they are moved down by the slice's y0. Where two slices overlap, the
 * line in the overlap was seen by both; each block is kept only by the slice that owns its vertical centre: the upper
 * slice owns everything above the middle of the overlap, the lower one the rest. So nothing is read twice and a
 * block cut by the upper slice's bottom edge is taken whole from the lower slice.
 */
export function mergeSliceBlocks<T extends { bbox: BBox }>(results: ReadonlyArray<{ slice: Slice; blocks: T[] }>): T[] {
  const ordered = [...results].sort((a, b) => a.slice.y0 - b.slice.y0);
  const out: T[] = [];
  ordered.forEach((r, i) => {
    const prev = ordered[i - 1];
    const next = ordered[i + 1];
    const lower = prev && r.slice.y0 < prev.slice.y1 ? (r.slice.y0 + prev.slice.y1) / 2 : -Infinity;
    const upper = next && next.slice.y0 < r.slice.y1 ? (next.slice.y0 + r.slice.y1) / 2 : Infinity;
    for (const b of r.blocks) {
      const bbox = offsetBBox(b.bbox, r.slice.y0);
      const centre = bbox.y + bbox.h / 2;
      if (centre < lower || centre >= upper) continue;
      out.push({ ...b, bbox });
    }
  });
  return out;
}

/** Page size used for a slice image (the standard page). */
export const SLICE_SIZE = { width: PAGE_WIDTH, height: SLICE_HEIGHT };
