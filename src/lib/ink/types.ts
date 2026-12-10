// Shared ink contract. Coordinates are in page units (CSS px of the page at
// zoom 1), so strokes are independent of screen size.
export type InkPoint = { x: number; y: number; pressure: number; t: number };

export type InkTool = "pen" | "highlighter";

/** Stroke smoothing: 0 Off (as captured), 1 Light, 2 Medium, 3 Strong. */
export type SmoothLevel = 0 | 1 | 2 | 3;
/** Strokes saved before the setting existed have no `smooth`; they render as Medium, exactly as they always did. */
export const DEFAULT_SMOOTH: SmoothLevel = 2;

export type Stroke = {
  id: string;
  tool: InkTool;
  /** CSS colour, or the token 'ink' meaning the current paper's ink colour (resolved at draw time; 'accent' likewise means the paper accent). */
  color: string;
  /** Base width in page units before pressure is applied. */
  size: number;
  points: InkPoint[];
  /** Watch & write: video position (seconds) when the stroke began. */
  video_time_s?: number;
  /** Smoothing level the stroke was written with. Missing = Medium (older strokes). */
  smooth?: SmoothLevel;
};

/** How the page is shown on screen: pan (page units), zoom and rotation (degrees). Never changes stroke data. */
export type Viewport = { x: number; y: number; scale: number; rotation: number };
export const DEFAULT_VIEWPORT: Viewport = { x: 0, y: 0, scale: 1, rotation: 0 };

/** Default page size in page units (A5-ish portrait). */
export const PAGE_WIDTH = 1000;
export const PAGE_HEIGHT = 1414;
