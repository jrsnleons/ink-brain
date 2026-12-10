// Where the margin time labels of a video note sit, and which of them need drawing.
//
// Labels live in page (world) units, so the view's transform moves and scales them with the ink. A label is
// positioned by its page point only; the screen position is the same maths the engine uses for the strokes.
import type { Viewport } from "@/lib/ink/types";
import { pageToScreen, type Rect, type Size } from "@/lib/viewport/transform";
import type { TimedLine } from "./timeLines";

/** A label box in page units: right-aligned text in [x, x + width], vertically centred on y. */
export interface LabelBox {
  key: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  time: number;
}

/** Page mode: labels fill the left margin of the page (the paper's first 104 units). */
export const PAGE_LABEL_WIDTH = 104;
export const PAGE_LABEL_FONT = 16;
/** Freeform: the label ends this far before the line's first ink. */
export const FREEFORM_LABEL_GAP = 14;
export const FREEFORM_LABEL_WIDTH = 120;
export const FREEFORM_LABEL_FONT = 18;

/** Labels of one page, in that page's own units. */
export function pageLabelBoxes(lines: readonly TimedLine[]): LabelBox[] {
  return lines.map((l, i) => ({ key: `${i}`, x: 0, y: l.y, width: PAGE_LABEL_WIDTH, fontSize: PAGE_LABEL_FONT, time: l.time }));
}

/** Freeform canvas: each label sits just left of where its line starts. */
export function freeformLabelBoxes(lines: readonly TimedLine[]): LabelBox[] {
  return lines.map((l, i) => ({
    key: `${i}`,
    x: l.x - FREEFORM_LABEL_GAP - FREEFORM_LABEL_WIDTH,
    y: l.y,
    width: FREEFORM_LABEL_WIDTH,
    fontSize: FREEFORM_LABEL_FONT,
    time: l.time,
  }));
}

/** Labels whose box touches `view` (a rectangle in the same units, padded by `pad`). The rest are not drawn. */
export function labelsInView(boxes: readonly LabelBox[], view: Rect | null, pad = 0): LabelBox[] {
  if (!view) return [...boxes];
  const x0 = view.x - pad;
  const y0 = view.y - pad;
  const x1 = view.x + view.w + pad;
  const y1 = view.y + view.h + pad;
  return boxes.filter((b) => b.x + b.width >= x0 && b.x <= x1 && b.y + b.fontSize / 2 >= y0 && b.y - b.fontSize / 2 <= y1);
}

/** The visible area, in one page's units, from the four view corners (page units of the whole column) and the page's top. */
export function pageViewRect(corners: ReadonlyArray<readonly [number, number]>, pageTop: number): Rect {
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1] - pageTop);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/**
 * Where a label lands on screen for an (absolute) viewport: its right edge, vertical centre and font size in px.
 * This is the engine's own transform, so it matches the ink exactly.
 */
export function labelOnScreen(box: LabelBox, view: Viewport, size: Size, pageTop = 0): { right: number; y: number; fontPx: number } {
  const [right, y] = pageToScreen(view, size, box.x + box.width, box.y + pageTop);
  return { right, y, fontPx: box.fontSize * view.scale };
}
