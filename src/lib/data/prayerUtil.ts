import type { Note, Prayer, VerseRefInput } from "./types";

export function cleanCategory(category: string | null | undefined): string | null {
  const c = category?.trim();
  return c ? c : null;
}

export function cleanPrayerText(text: string): string {
  const t = text.trim();
  if (!t) throw new Error("Prayer text is empty");
  return t;
}

/** Throws when the reference is not a valid book/chapter/verse range. verse_to 999 means "end of chapter". */
export function validateVerseRef(r: VerseRefInput): void {
  const isInt = Number.isInteger;
  if (!isInt(r.book) || r.book < 1 || r.book > 66) throw new Error("Book must be 1 to 66");
  if (!isInt(r.chapter) || r.chapter < 1) throw new Error("Chapter must be at least 1");
  if (!isInt(r.verse_from) || r.verse_from < 1) throw new Error("Verse must be at least 1");
  if (!isInt(r.verse_to) || r.verse_to < r.verse_from) throw new Error("Last verse cannot be before the first");
}

const byTimeDesc = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);

/** open: newest created first; answered: newest answered first; mixed: open first, then answered. */
export function sortPrayers(prayers: Prayer[]): Prayer[] {
  const open = prayers.filter((p) => p.status === "open").sort((a, b) => byTimeDesc(a.created_at, b.created_at));
  const done = prayers
    .filter((p) => p.status !== "open")
    .sort((a, b) => byTimeDesc(a.answered_at ?? a.updated_at, b.answered_at ?? b.updated_at));
  return [...open, ...done];
}

/** Distinct non-empty categories, case-insensitive dedupe (first spelling wins), sorted. */
export function distinctCategories(values: (string | null)[]): string[] {
  const seen = new Map<string, string>();
  for (const v of values) {
    const c = cleanCategory(v);
    if (c && !seen.has(c.toLowerCase())) seen.set(c.toLowerCase(), c);
  }
  return [...seen.values()].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
}

/**
 * True when `createdAt` falls on the same local month and day as `date`, in an
 * earlier local year. A Feb 29 note therefore only matches a Feb 29 date.
 */
export function isOnThisDay(createdAt: string, date: Date): boolean {
  const c = new Date(createdAt);
  return c.getFullYear() < date.getFullYear() && c.getMonth() === date.getMonth() && c.getDate() === date.getDate();
}

export function sortNotesNewestFirst(notes: Note[]): Note[] {
  return notes.sort((a, b) => byTimeDesc(a.created_at, b.created_at));
}
