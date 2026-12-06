// Freeform (infinite canvas) helpers: stored page size, and rendering the written region for the AI reader.
import { strokesBounds } from "@/lib/ink/cache";
import { drawStroke } from "@/lib/ink/render";
import { PAGE_HEIGHT, PAGE_WIDTH, type Stroke } from "@/lib/ink/types";
import type { BBox } from "@/lib/data/types";

/** Stored width/height of a freeform page: the strokes' bounding box, at least the default page size. */
export function freeformPageSize(strokes: ReadonlyArray<Stroke>): { width: number; height: number } {
  const b = strokesBounds(strokes);
  if (!b) return { width: PAGE_WIDTH, height: PAGE_HEIGHT };
  return { width: Math.max(PAGE_WIDTH, Math.ceil(b.w)), height: Math.max(PAGE_HEIGHT, Math.ceil(b.h)) };
}

/** The region of the canvas sent to the AI, and how it maps to the image. image px = (world - origin) * scale. */
export type AiRegion = { x: number; y: number; scale: number; width: number; height: number };

/** Longest image edge we send (the server accepts up to 2576). */
export const AI_MAX_EDGE = 2000;
const AI_PAD = 24;
const AI_MIN_EDGE = 64;

export function aiRegion(strokes: ReadonlyArray<Stroke>, maxEdge = AI_MAX_EDGE): AiRegion | null {
  const written = strokes.filter((s) => s.tool !== "highlighter");
  const b = strokesBounds(written);
  if (!b) return null;
  const w = b.w + 2 * AI_PAD;
  const h = b.h + 2 * AI_PAD;
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  const width = Math.max(AI_MIN_EDGE, Math.round(w * scale));
  const height = Math.max(AI_MIN_EDGE, Math.round(h * scale));
  return { x: b.x - AI_PAD, y: b.y - AI_PAD, scale, width, height };
}

/** Map a box in the rendered image's pixels back to canvas (world) units. */
export function bboxToWorld(box: BBox, region: AiRegion): BBox {
  const k = 1 / region.scale;
  return { x: region.x + box.x * k, y: region.y + box.y * k, w: box.w * k, h: box.h * k };
}

/** Render the written area (pens only, near-black on white) scaled to fit the AI limits. Browser only. */
export async function renderFreeformForAI(
  strokes: ReadonlyArray<Stroke>,
): Promise<{ image: string; width: number; height: number; region: AiRegion }> {
  if (typeof document === "undefined") throw new Error("renderFreeformForAI is browser-only");
  const region = aiRegion(strokes);
  if (!region) throw new Error("Nothing written on this canvas yet");
  const canvas = document.createElement("canvas");
  canvas.width = region.width;
  canvas.height = region.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is not available");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, region.width, region.height);
  ctx.setTransform(region.scale, 0, 0, region.scale, -region.x * region.scale, -region.y * region.scale);
  for (const s of strokes) {
    if (s.tool === "highlighter") continue;
    drawStroke(ctx, { ...s, color: "#111111" }, { paper: "white" });
  }
  return { image: canvas.toDataURL("image/png").split(",")[1] ?? "", width: region.width, height: region.height, region };
}
