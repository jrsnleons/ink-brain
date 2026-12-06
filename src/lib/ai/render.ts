// Renders a page of ink to a PNG for the handwriting reader. Browser only.
import { drawStroke } from "@/lib/ink/render";
import type { Stroke } from "@/lib/ink/types";

const OCR_INK = "#111111";

/**
 * Draw pen strokes (near-black, highlighters skipped) on white at 1 px = 1 page unit.
 * Returns base64 PNG without the data: prefix.
 */
export async function renderPageForAI(
  strokes: Stroke[],
  width: number,
  height: number,
): Promise<{ image: string; width: number; height: number }> {
  if (typeof document === "undefined" && typeof OffscreenCanvas === "undefined") {
    throw new Error("renderPageForAI is browser-only");
  }
  const w = Math.round(width);
  const h = Math.round(height);

  let ctx: CanvasRenderingContext2D | null;
  let toBase64: () => Promise<string>;
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    ctx = canvas.getContext("2d");
    toBase64 = async () => canvas.toDataURL("image/png").split(",")[1] ?? "";
  } else {
    const canvas = new OffscreenCanvas(w, h);
    ctx = canvas.getContext("2d") as unknown as CanvasRenderingContext2D | null;
    toBase64 = async () => {
      const blob = await canvas.convertToBlob({ type: "image/png" });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(bin);
    };
  }
  if (!ctx) throw new Error("Canvas 2D is not available");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  for (const s of strokes) {
    if (s.tool === "highlighter") continue;
    drawStroke(ctx, { ...s, color: OCR_INK }, { paper: "white" });
  }
  return { image: await toBase64(), width: w, height: h };
}
