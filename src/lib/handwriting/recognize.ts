// Read a few pen strokes (written in the text-box strip) as plain text.
import { renderPageForAI } from "@/lib/ai/render";
import { getReader } from "@/lib/reader";
import type { Stroke } from "@/lib/ink/types";
import { planCrop, transformStrokes } from "./geometry";

export interface RecognizeOptions {
  /** Multi-line fields get a newline between blocks; single-line fields get spaces. */
  multiline?: boolean;
}

/** Join block texts for the field: spaces for one line, newlines for a textarea. */
export function joinBlocks(blocks: ReadonlyArray<{ text: string }>, multiline = false): string {
  const parts = blocks.map((b) => b.text.trim()).filter(Boolean);
  return multiline ? parts.join("\n") : parts.join(" ").replace(/\s+/g, " ");
}

/** Crop, scale and render the strokes, send them to the reader (quality "line") and return the text. */
export async function recognizeLine(strokes: ReadonlyArray<Stroke>, opts: RecognizeOptions = {}): Promise<string> {
  const plan = planCrop(strokes);
  if (!plan) return "";
  const { image, width, height } = await renderPageForAI(transformStrokes(strokes, plan), plan.width, plan.height);
  const res = await getReader()({ image, width, height, quality: "line", noteType: "quick", existingTags: [] });
  return joinBlocks(res.blocks, opts.multiline);
}
