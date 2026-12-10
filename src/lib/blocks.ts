// Pure helpers for blocks and tags (no browser or store access).
import type { BBox, Block, BlockInput } from "@/lib/data/types";
import type { ReadBlock } from "@/lib/ai/types";
import { splitReadLinks } from "@/lib/links/parse";

/** Intersection over union of two rectangles. 0 when they do not overlap. */
export function iou(a: BBox, b: BBox): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

export const MATCH_IOU = 0.3;

/**
 * Turn freshly read blocks into BlockInputs. A new block that overlaps an old block
 * (IoU above the threshold) takes that block's id, so its tags and links survive.
 * Each old block is used at most once; the best overlaps are paired first.
 */
export function matchBlocks(oldBlocks: Block[], read: ReadBlock[], threshold = MATCH_IOU): BlockInput[] {
  const pairs: { n: number; o: number; score: number }[] = [];
  read.forEach((nb, n) => {
    oldBlocks.forEach((ob, o) => {
      if (!ob.bbox) return;
      const score = iou(nb.bbox, ob.bbox);
      if (score > threshold) pairs.push({ n, o, score });
    });
  });
  pairs.sort((a, b) => b.score - a.score);
  const idFor = new Map<number, string>();
  const used = new Set<number>();
  for (const p of pairs) {
    if (idFor.has(p.n) || used.has(p.o)) continue;
    idFor.set(p.n, oldBlocks[p.o].id);
    used.add(p.o);
  }
  const oldById = new Map(oldBlocks.map((b) => [b.id, b]));
  return read.map((nb, n) => {
    const id = idFor.get(n);
    // Already tracked as a prayer: nothing left to suggest.
    const tracked = id ? (oldById.get(id)?.is_prayer ?? false) : false;
    // Written [[Title]] stays a suggestion until the user accepts it.
    const split = splitReadLinks(nb.text, nb.links ?? []);
    return {
      ...(id ? { id } : {}),
      bbox: nb.bbox,
      text: split.text,
      order: n,
      suggested_tags: nb.suggested_tags,
      suggested_prayer: nb.prayer_request === true && !tracked,
      suggested_links: split.links,
    };
  });
}

export const TAG_MAX_LENGTH = 40;

/**
 * How tag names are compared: Unicode NFC, locale-independent lower case, and the "i + combining dot above" that
 * a dotted capital I (İ) lowercases to folded back to a plain i, so "İstanbul" and "istanbul" are one tag.
 */
export function tagKey(name: string): string {
  return name.normalize("NFC").toLocaleLowerCase("und").replace(/i\u0307/g, "i").normalize("NFC");
}

/** "#Prayer  " -> "prayer". Empty string when nothing usable is left. Capped at TAG_MAX_LENGTH characters. */
export function normalizeTagName(raw: string): string {
  const clean = tagKey(raw.normalize("NFC").trim().replace(/^#+/, "").trim().replace(/\s+/g, "-"));
  return Array.from(clean).slice(0, TAG_MAX_LENGTH).join("");
}

/** AI-suggested tags worth showing: trimmed, no duplicates (Faith / faith), none the block already has (T-3). */
export function visibleSuggestions(suggested: string[], haveNames: Iterable<string>): string[] {
  const seen = new Set<string>();
  for (const n of haveNames) seen.add(normalizeTagName(n));
  const out: string[] = [];
  for (const s of suggested) {
    const key = normalizeTagName(s);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(s.trim().replace(/^#+/, "").trim());
  }
  return out;
}

// Tag dots and chips on the black chrome. Colours come from the Tags design.
const TAG_COLORS = ["#B9A2FF", "#F2C46B", "#86D9A8", "#8CC4F2", "#6FD6CB", "#F49AD0", "#F59A8E", "#C3C8D0", "#E8B871"];

export function tagColor(tag: { name: string; color: string | null }): string {
  if (tag.color && /^#[0-9a-f]{6}$/i.test(tag.color)) return tag.color;
  let h = 0;
  for (const ch of tag.name.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TAG_COLORS[h % TAG_COLORS.length];
}
