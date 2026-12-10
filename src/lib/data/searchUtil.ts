// Client-side search helpers used by LocalStore (on-device notes). Mirrors the behaviour of the
// Postgres function public.search_notes: every word must match, as a prefix, ignoring case and accents.

export const SNIPPET_WORDS = 30;

/**
 * Highlight markers in snippets: private-use characters, so a real [[wikilink]] in the text is never mistaken for a
 * highlight. The SQL function public.search_notes uses the same two characters as StartSel / StopSel.
 */
export const MARK_START = "\uE000";
export const MARK_END = "\uE001";

/** Remove the highlight markers (and any private-use character already in the text). */
export function stripMarks(s: string): string {
  return s.replace(/[\uE000\uE001]/g, "");
}
const MAX_TERMS = 8;

type Word = { start: number; end: number; norm: string };

/** Lower-case and strip accents. */
export function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();
}

/** Words of a string with their positions in the original text. */
function words(text: string): Word[] {
  const out: Word[] = [];
  for (const m of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    out.push({ start: m.index, end: m.index + m[0].length, norm: fold(m[0]) });
  }
  return out;
}

/** The distinct, folded search words of a query (letters and digits only, at most 8). */
export function queryTerms(query: string): string[] {
  const terms: string[] = [];
  for (const w of words(query)) if (!terms.includes(w.norm)) terms.push(w.norm);
  return terms.slice(0, MAX_TERMS);
}

export type TextMatch = {
  /** How many words in the text matched a query term. */
  hits: number;
  /** Text window around the first match with matched words wrapped in MARK_START and MARK_END. */
  snippet: string;
};

/** Null unless every term is a prefix of at least one word in `text`. */
export function matchText(text: string, terms: string[], maxWords = SNIPPET_WORDS): TextMatch | null {
  if (terms.length === 0) return null;
  text = stripMarks(text);
  const ws = words(text);
  if (!terms.every((t) => ws.some((w) => w.norm.startsWith(t)))) return null;
  const hitIdx: number[] = [];
  ws.forEach((w, i) => {
    if (terms.some((t) => w.norm.startsWith(t))) hitIdx.push(i);
  });

  const first = hitIdx[0];
  const start = Math.max(0, Math.min(first - Math.floor(maxWords / 3), ws.length - maxWords));
  const end = Math.min(ws.length, start + maxWords);
  const from = start === 0 ? 0 : ws[start].start;
  const to = end === ws.length ? text.length : ws[end - 1].end;

  let out = start > 0 ? "…" : "";
  let cursor = from;
  for (const i of hitIdx) {
    if (i < start || i >= end) continue;
    out += text.slice(cursor, ws[i].start) + MARK_START + text.slice(ws[i].start, ws[i].end) + MARK_END;
    cursor = ws[i].end;
  }
  out += text.slice(cursor, to);
  if (end < ws.length) out += "…";
  return { hits: hitIdx.length, snippet: out.trim() };
}

// Question keywords (Ask your notes), shared by the server route and the local-mode client

const STOP_WORDS = new Set(
  (
    "a about above after again all also am an and any are as at be because been before being below between both but by " +
    "can could did do does doing down during each few for from further had has have having he her here hers herself him " +
    "himself his how i if in into is it its itself just me more most my myself no nor not of off on once only or other " +
    "our ours ourselves out over own same she should so some such than that the their theirs them themselves then there " +
    "these they this those through to too under until up very was we were what when where which while who whom why will " +
    "with would you your yours yourself yourselves tell show give find say said write wrote written notes note about " +
    "learned learn think thought know known got get"
  ).split(" "),
);

function wordsOf(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 1 || /\d/.test(w));
}

/** Question words without stop-words, distinct, at most 8. Falls back to all words when nothing is left. */
export function extractKeywords(question: string): string[] {
  const all = [...new Set(wordsOf(question))];
  const kept = all.filter((w) => !STOP_WORDS.has(w));
  return (kept.length > 0 ? kept : all).slice(0, 8);
}
