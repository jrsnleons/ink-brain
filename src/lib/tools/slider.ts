// Thickness ranges and the logarithmic slider mapping (page units; 1000 units is the page width).
export type ToolKind = "pen" | "highlighter" | "eraser";

export interface ToolRange {
  min: number;
  max: number;
  def: number;
}

export const RANGES: Record<ToolKind, ToolRange> = {
  pen: { min: 0.6, max: 8, def: 1.6 },
  highlighter: { min: 8, max: 48, def: 18 },
  eraser: { min: 6, max: 60, def: 18 },
};

export const DEFAULT_PRESETS: Record<ToolKind, number[]> = {
  pen: [0.8, 1.2, 1.6, 2.4, 3.5],
  highlighter: [12, 18, 28, 36, 48],
  eraser: [8, 14, 24, 38, 56],
};

export const PRESET_COUNT = 5;

/** The step a value snaps to: pens 0.1 below 3 and 0.25 above, everything else whole units. */
export function stepFor(kind: ToolKind, v: number): number {
  if (kind === "pen") return v < 3 ? 0.1 : 0.25;
  return 1;
}

export function clampWidth(kind: ToolKind, v: number): number {
  const { min, max } = RANGES[kind];
  return Math.min(max, Math.max(min, v));
}

/** Clamp, then round to the tool's step (pens: 0.1 up to 3, 0.25 above). */
export function snapWidth(kind: ToolKind, v: number): number {
  const c = clampWidth(kind, v);
  const step = stepFor(kind, c);
  const snapped = Math.round(c / step) * step;
  return Math.round(clampWidth(kind, snapped) * 100) / 100;
}

/** Slider position (0..1) of a width: ln(v / min) / ln(max / min). */
export function widthToPos(kind: ToolKind, v: number): number {
  const { min, max } = RANGES[kind];
  const c = clampWidth(kind, v);
  return Math.log(c / min) / Math.log(max / min);
}

/** Width at a slider position (0..1), snapped to the tool's step. */
export function posToWidth(kind: ToolKind, pos: number): number {
  const { min, max } = RANGES[kind];
  const p = Math.min(1, Math.max(0, pos));
  return snapWidth(kind, min * Math.pow(max / min, p));
}

/** "1.6", "12", "0.75": trims needless decimals. */
export function formatWidth(v: number): string {
  const r = Math.round(v * 100) / 100;
  return Number.isInteger(r) ? String(r) : String(parseFloat(r.toFixed(2)));
}

/** Rough millimetres on paper (1000 units is about 148 mm, an A5 width). */
export function widthToMm(v: number): number {
  return Math.round(v * 0.148 * 100) / 100;
}
