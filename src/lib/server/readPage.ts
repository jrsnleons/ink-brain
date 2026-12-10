// Pure core of POST /api/read-page. All I/O (Anthropic client, user verification)
// is injected so it can be unit tested. Server only: never import from client code.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { ReadPageError, ReadPageResponse, ReadQuality } from "@/lib/ai/types";
import { splitReadLinks } from "@/lib/links/parse";

export const MODELS: Record<ReadQuality, string> = {
  fast: "claude-haiku-5-5",
  careful: "claude-sonnet-5-5",
  line: "claude-haiku-5-5",
};
const EFFORT: Record<ReadQuality, "low" | "medium"> = { fast: "low", careful: "medium", line: "low" };

// Vercel rejects request bodies above 4.5 MB, and the image travels as base64 (x 4/3): 3.2 MB of PNG fits.
export const MAX_IMAGE_BYTES = Math.floor(3.2 * 1024 * 1024);
export const MAX_EDGE = 2576;
/** Largest visual-token grid the model reads without resizing. */
export const MAX_TILES = 4784;
export const RATE_LIMIT = 20;
export const RATE_WINDOW_MS = 60_000;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export const RequestSchema = z.object({
  // String cap (3.2 MB of bytes is ~4.3 MB of base64); exact byte size is checked below.
  image: z.string().min(1).max(4_500_000),
  width: z.number().int().positive().max(MAX_EDGE),
  height: z.number().int().positive().max(MAX_EDGE),
  quality: z.enum(["fast", "careful", "line"]),
  noteType: z.enum(["journal", "freeform", "video", "webclip", "quick", "devotional"]),
  existingTags: z.array(z.string().max(80)).max(500).default([]),
});

const OutputSchema = z.object({
  blocks: z.array(
    z.object({
      x: z.number(),
      y: z.number(),
      w: z.number(),
      h: z.number(),
      text: z.string(),
      suggested_tags: z.array(z.string()),
      // A hint only: the UI shows it and the user decides. Never creates a prayer.
      prayer_request: z.boolean(),
      // Titles the writer marked with double square brackets. A hint only: the UI offers each as a suggestion.
      links: z.array(z.string()),
    }),
  ),
});

export type Result = { status: number; body: ReadPageResponse | ReadPageError };

export interface AnthropicLike {
  messages: {
    parse(params: Record<string, unknown>): Promise<{
      parsed_output: z.infer<typeof OutputSchema> | null;
      stop_reason: string | null;
    }>;
  };
}

export interface RateLimiter {
  /** Returns true when the call is allowed. */
  allow(key: string): boolean;
}

/** Best-effort, per-instance sliding window. Serverless instances do not share it. */
export function createRateLimiter(limit = RATE_LIMIT, windowMs = RATE_WINDOW_MS, now: () => number = Date.now): RateLimiter {
  const hits = new Map<string, number[]>();
  return {
    allow(key) {
      const t = now();
      const recent = (hits.get(key) ?? []).filter((h) => t - h < windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return false;
      }
      recent.push(t);
      hits.set(key, recent);
      if (hits.size > 5000) {
        for (const [k, v] of hits) if (v.every((h) => t - h >= windowMs)) hits.delete(k);
      }
      return true;
    },
  };
}

export interface ReadPageDeps {
  /** Returns the Anthropic client, or null when ANTHROPIC_API_KEY is not configured. */
  getClient(): AnthropicLike | null;
  /** Verifies a Supabase access token. Returns the user id or null. */
  verifyUser(token: string): Promise<{ id: string } | null>;
  rateLimiter: RateLimiter;
}

const err = (status: number, code: ReadPageError["code"], error: string): Result => ({ status, body: { error, code } });

export function bearerToken(header: string | null | undefined): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  return m ? m[1] : null;
}

function decodedSize(b64: string): number {
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

/** Returns an error string, or null when the PNG header is fine and matches width x height. */
function checkPng(b64: string, width: number, height: number): string | null {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return "image is not valid base64";
  if (decodedSize(b64) > MAX_IMAGE_BYTES) return "image is too large";
  const head = Buffer.from(b64.slice(0, 48), "base64"); // 36 bytes: signature + IHDR
  if (head.length < 24 || !PNG_SIGNATURE.every((b, i) => head[i] === b)) return "image is not a PNG";
  if (head.readUInt32BE(16) !== width || head.readUInt32BE(20) !== height) return "image size does not match width/height";
  return null;
}

const SYSTEM_PROMPT = `You are transcribing a person's handwritten notes page from an image.
Rules:
- Return one block per paragraph or visually separate group of lines, in reading order.
- Transcribe faithfully. Keep the writer's own words and spelling. Fix nothing except obvious letter-shape ambiguity. Mark a truly illegible word as [?].
- Ignore paper lines, dots and grid marks.
- For each block, suggest 0 to 3 short lowercase tags describing its topic. Prefer names from the existing tags list when they fit; otherwise propose new ones. An empty list is fine.
- For each block, set prayer_request to true ONLY when the block is the writer asking God for something, for themselves or for someone else (a petition or intercession), for example "Lord, please heal Mum's back" or "pray for Ana's exam". Set it to false for thanks, praise, reflections, sermon notes, Bible study, to-do lists and everything else. When unsure, false.
- For each block, set links to the titles the writer marked as links by writing DOUBLE square brackets around them, like [[Sermon notes]] (use the words inside the brackets, without the brackets). Do this ONLY when double square brackets are clearly written. Never invent a link, never link a word because it looks like a note name, and a single bracket [like this] is not a link. Otherwise links is an empty list. In text, write the words without the brackets.
- Coordinates are ABSOLUTE PIXELS in the image you see: x and y are the top-left corner of the block, w and h its width and height. The origin is the top-left of the image. Never normalise to 0-1000 or 0-1.
- Do not comment on, summarise or answer the content. Output only the structured result.`;

/** Prompt for quality "line": one short entry written into a text box. */
const LINE_SYSTEM_PROMPT = `You are transcribing a person's handwriting from an image.
This image is a single short handwritten entry for a text box (a title, search term, tag, name or short sentence). Return exactly what is written as one block; no tags (empty array); prayer_request false.
Rules:
- Transcribe faithfully. Keep the writer's own words and spelling. Mark a truly illegible word as [?].
- Coordinates are ABSOLUTE PIXELS in the image you see: x and y are the top-left corner of the block, w and h its width and height. The origin is the top-left of the image.
- links is always an empty list.
- Do not comment on, summarise or answer the content. Output only the structured result.`;

/** A tag goes into the prompt as one plain token: no line breaks, control characters or angle brackets (R-4). */
const plainTag = (t: string) => t.replace(/[\u0000-\u001f\u007f<>]+/g, " ").replace(/\s+/g, " ").trim();

function userText(width: number, height: number, noteType: string, existingTags: string[]): string {
  const journal =
    noteType === "journal"
      ? "This is a journal page: personal prayers or diary. Transcribe it exactly; do not comment on it.\n"
      : "";
  return `Image size: ${width} x ${height} px.
Note type: ${noteType}.
${journal}Existing tags: ${existingTags.length ? existingTags.map(plainTag).join(", ") : "(none)"}.
Transcribe the handwriting into blocks.`;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function normaliseTags(tags: string[]): string[] {
  const out: string[] = [];
  for (const t of tags) {
    const n = t.trim().toLowerCase();
    if (n && !out.includes(n)) out.push(n);
    if (out.length === 3) break;
  }
  return out;
}

function mapBlocks(
  parsed: z.infer<typeof OutputSchema>,
  width: number,
  height: number,
  line = false,
): ReadPageResponse["blocks"] {
  const blocks: ReadPageResponse["blocks"] = [];
  for (const b of parsed.blocks) {
    const raw = b.text.trim();
    if (!raw) continue;
    // Written [[brackets]] never reach the stored text as a link: they become plain words plus a suggestion.
    // (Text-box input keeps the brackets: the writer is typing a link into a paragraph.)
    const split = line ? { text: raw, links: [] } : splitReadLinks(raw, b.links ?? []);
    const text = split.text.trim();
    if (!text) continue;
    const x = clamp(Math.round(b.x), 0, width - 1);
    const y = clamp(Math.round(b.y), 0, height - 1);
    const w = clamp(Math.round(b.w), 1, width - x);
    const h = clamp(Math.round(b.h), 1, height - y);
    blocks.push({
      bbox: { x, y, w, h },
      text,
      // Text-box input never carries suggestions, whatever the model returned.
      suggested_tags: line ? [] : normaliseTags(b.suggested_tags),
      prayer_request: line ? false : b.prayer_request === true,
      links: split.links,
    });
  }
  return blocks;
}

export async function handleReadPage(
  authHeader: string | null | undefined,
  rawBody: unknown,
  deps: ReadPageDeps,
): Promise<Result> {
  const token = bearerToken(authHeader);
  if (!token) return err(401, "unauthorized", "Missing bearer token");
  let user: { id: string } | null = null;
  try {
    user = await deps.verifyUser(token);
  } catch {
    user = null;
  }
  if (!user) return err(401, "unauthorized", "Invalid or expired session");

  const parsedBody = RequestSchema.safeParse(rawBody);
  if (!parsedBody.success) return err(400, "bad_request", "Invalid request body");
  const req = parsedBody.data;

  const pngProblem = checkPng(req.image, req.width, req.height);
  if (pngProblem) return err(400, "bad_request", pngProblem);
  if (Math.ceil(req.width / 28) * Math.ceil(req.height / 28) > MAX_TILES) {
    return err(400, "bad_request", "image is too large to read without being resized");
  }

  const client = deps.getClient();
  if (!client) return err(503, "ai_unavailable", "Handwriting reading is not available right now");

  if (!deps.rateLimiter.allow(user.id)) return err(429, "rate_limited", "Too many requests, try again in a minute");

  const model = MODELS[req.quality];
  try {
    const response = await client.messages.parse({
      model,
      max_tokens: 16000,
      system: req.quality === "line" ? LINE_SYSTEM_PROMPT : SYSTEM_PROMPT,
      output_config: { format: zodOutputFormat(OutputSchema), effort: EFFORT[req.quality] },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: "image/png", data: req.image } },
            { type: "text", text: userText(req.width, req.height, req.noteType, req.existingTags) },
          ],
        },
      ],
    });
    if (response.stop_reason === "refusal") return err(502, "ai_error", "The model declined to read this page");
    if (!response.parsed_output) return err(502, "ai_error", "Could not read the model's answer");
    return { status: 200, body: { blocks: mapBlocks(response.parsed_output, req.width, req.height, req.quality === "line"), model } };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) {
      console.error("read-page: upstream rate limited");
      return err(429, "rate_limited", "The reading service is busy, try again shortly");
    }
    if (e instanceof Anthropic.AuthenticationError) {
      console.error("read-page: upstream authentication failed");
      return err(503, "ai_unavailable", "Handwriting reading is not available right now");
    }
    if (e instanceof Anthropic.APIError) {
      console.error(`read-page: upstream error status=${e.status ?? "n/a"}`);
      return err(502, "ai_error", "The reading service failed, try again");
    }
    console.error("read-page: unexpected error");
    return err(502, "ai_error", "The reading service failed, try again");
  }
}
