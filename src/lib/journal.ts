import type { VerseRefInput } from "@/lib/data/types";

/** "Sunday, 6 December" */
export function journalTitle(d: Date = new Date()): string {
  const weekday = d.toLocaleDateString("en-US", { weekday: "long" });
  const month = d.toLocaleDateString("en-US", { month: "long" });
  return `${weekday}, ${d.getDate()} ${month}`;
}

// The data model has no field for the "Dear God," salutation, so it is a per-device nicety.
const dearKey = (noteId: string) => `inkbrain:dear-god:${noteId}`;

export function getDearGod(noteId: string): boolean {
  try {
    return window.localStorage.getItem(dearKey(noteId)) === "1";
  } catch {
    return false;
  }
}

export function setDearGod(noteId: string, on: boolean): void {
  try {
    if (on) window.localStorage.setItem(dearKey(noteId), "1");
    else window.localStorage.removeItem(dearKey(noteId));
  } catch {
    /* storage unavailable: the salutation is just not remembered */
  }
}

const refKey = (r: VerseRefInput) => `${r.book}:${r.chapter}:${r.verse_from}:${r.verse_to}`;

/** Distinct references (order kept) so a block that mentions "John 3:16" twice stores it once. */
export function uniqueRefs(refs: VerseRefInput[]): VerseRefInput[] {
  const seen = new Set<string>();
  const out: VerseRefInput[] = [];
  for (const r of refs) {
    const k = refKey(r);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ book: r.book, chapter: r.chapter, verse_from: r.verse_from, verse_to: r.verse_to });
  }
  return out;
}

export function sameRefs(a: VerseRefInput[], b: VerseRefInput[]): boolean {
  if (a.length !== b.length) return false;
  const ka = new Set(a.map(refKey));
  return b.every((r) => ka.has(refKey(r)));
}

/** True when a stroke reaches the bottom 15% of the page. */
export function touchesPageBottom(points: { y: number }[], pageHeight: number): boolean {
  const limit = pageHeight * 0.85;
  return points.some((p) => p.y >= limit);
}
