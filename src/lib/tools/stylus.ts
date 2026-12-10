// Which tool a pointer-down means, given the stylus buttons and the pen-button setting. Pure.
import { ERASER_RADIUS } from "@/lib/ink/erase";
import type { ToolSettings } from "./settings";

export type DrawMode = "pen" | "highlighter" | "eraser";
export type ActiveTool = DrawMode | "lasso";

export interface PointerButtons {
  pointerType: string;
  /** PointerEvent.button of the pointerdown (5 is the eraser end). */
  button: number;
  /** PointerEvent.buttons at the pointerdown (1 contact, 2 barrel, 32 eraser end). */
  buttons: number;
}

export interface ModeResult {
  mode: DrawMode;
  /** True when the stylus button chose the mode for this one stroke (the selected tool is not changed). */
  byButton: boolean;
}

/**
 * Stylus eraser end (buttons & 32 or button 5) always erases. The barrel button (buttons & 2 on a pen)
 * follows the "Pen button" setting. Otherwise the selected tool decides ("lasso" never draws: it falls back to the pen
 * only for callers that have no lasso).
 */
export function resolveMode(p: PointerButtons, tool: ActiveTool, s: Pick<ToolSettings, "penButton">): ModeResult {
  if (p.button === 5 || (p.buttons & 32) !== 0) return { mode: "eraser", byButton: true };
  if (p.pointerType === "pen" && (p.buttons & 2) !== 0) {
    if (s.penButton === "eraser") return { mode: "eraser", byButton: true };
    if (s.penButton === "highlighter") return { mode: "highlighter", byButton: true };
  }
  return { mode: tool === "lasso" ? "pen" : tool, byButton: false };
}

/** Eraser circle radius in page units. Stroke mode never goes below the classic radius so it stays easy to hit. */
export function eraserRadius(s: Pick<ToolSettings, "eraser" | "eraserMode">): number {
  const half = s.eraser.width / 2;
  return s.eraserMode === "area" ? half : Math.max(ERASER_RADIUS, half);
}
