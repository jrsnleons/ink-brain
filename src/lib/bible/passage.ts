// Server-side logic for /api/bible/passage, written to be testable with an injected fetch.
import type { BibleTranslation, VerseRefInput } from "@/lib/data/types";
import { getBook } from "./books";
import { cleanVerseText } from "./clean";
import { END_OF_CHAPTER, formatRef } from "./parse";
import { TRANSLATIONS, type Passage, type PassageVerse } from "./types";

/** Verses per chapter never exceed 176; a little room for translations that split verses. */
export const MAX_VERSE = 200;

export const BOLLS_BASE = "https://bolls.life";

export function chapterUrl(t: BibleTranslation, book: number, chapter: number): string {
  return `${BOLLS_BASE}/get-text/${t}/${book}/${chapter}/`;
}

export class PassageError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function isTranslation(t: unknown): t is BibleTranslation {
  return typeof t === "string" && TRANSLATIONS.some((x) => x.id === t);
}

/** Validate query params. Returns the ref or an error message. */
export function parsePassageParams(p: URLSearchParams): { t: BibleTranslation; ref: VerseRefInput } | { error: string } {
  const t = p.get("t") ?? "";
  if (!isTranslation(t)) return { error: "Unknown translation" };
  const int = (k: string): number | null => {
    const v = p.get(k);
    if (v === null || !/^\d{1,4}$/.test(v)) return null;
    return Number(v);
  };
  const b = int("b");
  const c = int("c");
  const v1 = int("v1");
  const v2 = p.get("v2") === null ? v1 : int("v2");
  if (b === null || c === null || v1 === null || v2 === null) return { error: "Invalid reference" };
  const book = getBook(b);
  if (!book) return { error: "Unknown book" };
  if (c < 1 || c > book.chapters) return { error: "Chapter out of range" };
  if (v1 < 1 || v2 < v1) return { error: "Invalid verse range" };
  // No chapter has more than 176 verses (Psalm 119); 999 still means "to the end of the chapter".
  if (v1 > MAX_VERSE || (v2 > MAX_VERSE && v2 < END_OF_CHAPTER) || v2 > END_OF_CHAPTER) return { error: "Verse out of range" };
  return { t, ref: { book: b, chapter: c, verse_from: v1, verse_to: v2 } };
}

/** bolls.life returns a notice instead of verses for translations it can no longer serve. */
export function looksLikeUnavailableNotice(verses: { text: string }[]): boolean {
  if (verses.length === 0) return false;
  const first = verses[0].text;
  return /prohibited me from using/i.test(first) || (verses.length > 1 && first.length > 300 && verses.every((v) => v.text === first));
}

/** Normalise whatever bolls.life returned into sorted, cleaned verses. */
export function normalizeRows(data: unknown): PassageVerse[] {
  const rows = Array.isArray(data) ? data : [];
  const out: PassageVerse[] = [];
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const verse = Number(o.verse ?? o.verse_number ?? o.v);
    const rawText = o.text ?? o.verse_text;
    if (!Number.isFinite(verse) || typeof rawText !== "string") continue;
    const text = cleanVerseText(rawText);
    if (text) out.push({ verse, text });
  }
  return out.sort((a, b) => a.verse - b.verse);
}

/** Slice a chapter to [from, to]; to >= END_OF_CHAPTER means to the end. */
export function sliceVerses(all: PassageVerse[], from: number, to: number): PassageVerse[] {
  const hi = to >= END_OF_CHAPTER ? Number.POSITIVE_INFINITY : to;
  return all.filter((v) => v.verse >= from && v.verse <= hi);
}

export type FetchLike = (
  url: string,
  init?: { signal?: AbortSignal; headers?: Record<string, string> },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** The whole chapter (cleaned, sorted verses) from bolls.life. */
export async function fetchChapter(
  ref: Pick<VerseRefInput, "book" | "chapter">,
  t: BibleTranslation,
  fetchFn: FetchLike,
  timeoutMs = 8000,
): Promise<PassageVerse[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let data: unknown;
  try {
    const res = await fetchFn(chapterUrl(t, ref.book, ref.chapter), {
      signal: ctrl.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw new PassageError(`Upstream returned ${res.status}`, 502);
    data = await res.json();
  } catch (e) {
    if (e instanceof PassageError) throw e;
    throw new PassageError(ctrl.signal.aborted ? "Upstream timed out" : "Could not reach the Bible text service", 502);
  } finally {
    clearTimeout(timer);
  }
  const all = normalizeRows(data);
  if (looksLikeUnavailableNotice(all)) throw new PassageError(`${t} is not available from bolls.life`, 502);
  return all;
}

/** Cut a chapter down to the requested verses. 404 when none of them exist. */
export function passageFromChapter(ref: VerseRefInput, t: BibleTranslation, chapter: PassageVerse[]): Passage {
  const verses = sliceVerses(chapter, ref.verse_from, ref.verse_to);
  if (verses.length === 0) throw new PassageError("Passage not found", 404);
  return { ref, translation: t, label: formatRef(ref), verses };
}

export async function fetchPassage(
  ref: VerseRefInput,
  t: BibleTranslation,
  fetchFn: FetchLike,
  timeoutMs = 8000,
): Promise<Passage> {
  return passageFromChapter(ref, t, await fetchChapter(ref, t, fetchFn, timeoutMs));
}

/** Tiny in-memory LRU. */
export class Lru<V> {
  private m = new Map<string, V>();
  private max: number;
  constructor(max: number) {
    this.max = max;
  }
  get(k: string): V | undefined {
    const v = this.m.get(k);
    if (v !== undefined) {
      this.m.delete(k);
      this.m.set(k, v);
    }
    return v;
  }
  set(k: string, v: V): void {
    this.m.delete(k);
    this.m.set(k, v);
    if (this.m.size > this.max) this.m.delete(this.m.keys().next().value as string);
  }
  get size(): number {
    return this.m.size;
  }
}
