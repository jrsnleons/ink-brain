// Contract for the handwriting-reading server route (POST {API_BASE}/api/read-page).
import type { BBox, NoteType } from "@/lib/data/types";

// fast = Claude Haiku 5.5, careful = Claude Sonnet 5.5 ("Re-read"),
// line = Haiku 5.5 with a short-entry prompt, for pen input into text boxes (one block, no tags).
export type ReadQuality = "fast" | "careful" | "line";

export type ReadPageRequest = {
  /** PNG of the page ink on a plain background, base64 without the data: prefix. */
  image: string;
  /** Image size in px. The page is rendered at 1 px = 1 page unit, so bboxes come back in page units. */
  width: number;
  height: number;
  quality: ReadQuality;
  noteType: NoteType;
  /** The user's existing tag names, so suggestions reuse them. */
  existingTags: string[];
};

export type ReadBlock = {
  bbox: BBox;
  text: string;
  suggested_tags: string[];
  /** Phase 3: true when the block reads like a prayer request. A hint only; never applied automatically. */
  prayer_request?: boolean;
};

export type ReadPageResponse = { blocks: ReadBlock[]; model: string };

export type ReadPageError = { error: string; code: "unauthorized" | "bad_request" | "rate_limited" | "ai_unavailable" | "ai_error" };
