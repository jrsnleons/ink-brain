// Pure helpers for the devotional screen: how the writing pages grow, what counts as progress, reading windows,
// and the application checklist. No browser or store access, so the maths is unit tested.
import type { ApplicationItem, DevoSection } from "@/lib/data/types";
import { DEVO_LONG_HEIGHT, DEVO_QUESTION_HEIGHT } from "@/lib/data/types";
import { PAGE_HEIGHT, type Stroke } from "@/lib/ink/types";
import { planSlices, strokeSpan, type Slice, type Span } from "@/lib/journalLong";

export type Growth = { start: number; margin: number; step: number };

/** Question pages start short and grow by 700 when a stroke ends within 300 of the bottom. */
export const QUESTION_GROWTH: Growth = { start: DEVO_QUESTION_HEIGHT, margin: 300, step: 700 };
/** Reflect and prayer start long and grow like the long journal: 1414 more when within 600 of the bottom. */
export const LONG_GROWTH: Growth = { start: DEVO_LONG_HEIGHT, margin: 600, step: PAGE_HEIGHT };

export function growthFor(kind: DevoSection["kind"]): Growth {
  return kind === "question" ? QUESTION_GROWTH : LONG_GROWTH;
}

/** The page height after a stroke whose lowest point is `maxY`. Never shrinks; never below the section's start height. */
export function grownBy(height: number, maxY: number, g: Growth): number {
  let h = Math.max(height, g.start);
  let guard = 0;
  while (maxY > h - g.margin && guard++ < 1000) h += g.step;
  return h;
}

/** Height to use for a stored page (older or odd rows fall back to the section's start height). */
export function pageHeightFor(kind: DevoSection["kind"], stored: number | undefined): number {
  const g = growthFor(kind);
  return stored && stored > g.start ? stored : g.start;
}

export function hasInk(strokes: ReadonlyArray<Pick<Stroke, "tool">> | undefined): boolean {
  return !!strokes && strokes.length > 0;
}

/** Questions with at least one stroke, out of all questions. */
export function questionProgress(
  sections: DevoSection[],
  strokes: ReadonlyArray<ReadonlyArray<Stroke> | undefined>,
): { answered: number; total: number } {
  let answered = 0;
  let total = 0;
  sections.forEach((s, i) => {
    if (s.kind !== "question") return;
    total++;
    if (hasInk(strokes[i])) answered++;
  });
  return { answered, total };
}

export function actionProgress(items: ReadonlyArray<ApplicationItem>): { done: number; total: number } {
  const real = items.filter((i) => i.text.trim());
  return { done: real.filter((i) => i.done).length, total: real.length };
}

/** "3 of 4 questions answered · 2/3 actions done" (the actions part is left out when there are none). */
export function progressLabel(q: { answered: number; total: number }, a: { done: number; total: number }): string {
  const parts: string[] = [];
  if (q.total > 0) parts.push(`${q.answered} of ${q.total} ${q.total === 1 ? "question" : "questions"} answered`);
  if (a.total > 0) parts.push(`${a.done}/${a.total} actions done`);
  return parts.join(" · ") || "Not started";
}

/**
 * The windows to send to the reader for one page. Ink that fits one standard page is one window (a normal page);
 * taller ink is read in 1000 x 1414 slices, like the long journal.
 */
export function readWindows(strokes: ReadonlyArray<Stroke>): Slice[] {
  const spans = strokes.filter((s) => s.tool !== "highlighter").map(strokeSpan).filter((x): x is Span => x !== null);
  if (spans.length === 0) return [];
  if (Math.max(...spans.map((s) => s.maxY)) <= PAGE_HEIGHT) return [{ y0: 0, y1: PAGE_HEIGHT }];
  return planSlices(spans);
}

// ---------------------------------------------------------------------------
// Application checklist
// ---------------------------------------------------------------------------

export function newActionId(): string {
  const r = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2);
  return `a-${r}`;
}

export function addAction(items: ApplicationItem[], text: string, id: string = newActionId()): ApplicationItem[] {
  const t = text.trim();
  return t ? [...items, { id, text: t, done: false }] : items;
}

export function toggleAction(items: ApplicationItem[], id: string): ApplicationItem[] {
  return items.map((i) => (i.id === id ? { ...i, done: !i.done } : i));
}

export function editAction(items: ApplicationItem[], id: string, text: string): ApplicationItem[] {
  return items.map((i) => (i.id === id ? { ...i, text } : i));
}

export function removeAction(items: ApplicationItem[], id: string): ApplicationItem[] {
  return items.filter((i) => i.id !== id);
}

/** Drop rows left blank after editing (kept while typing, cleaned when saved). */
export function dropBlankActions(items: ApplicationItem[]): ApplicationItem[] {
  return items.filter((i) => i.text.trim());
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

function parts(date: string | null): Date | null {
  const m = date ? /^(\d{4})-(\d{2})-(\d{2})/.exec(date) : null;
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** "Sunday, December 6, 2026" from YYYY-MM-DD (local calendar day, no time zone shift). */
export function longDate(date: string | null): string {
  return parts(date)?.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }) ?? "";
}

/** "Dec 6" */
export function shortDay(date: string | null): string {
  return parts(date)?.toLocaleDateString("en-US", { month: "short", day: "numeric" }) ?? "";
}

/** YYYY-MM for a month picker, `back` months before `from`. */
export function monthKey(from: Date, back = 0): string {
  const d = new Date(from.getFullYear(), from.getMonth() - back, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(key: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(key);
  if (!m) return key;
  return new Date(Number(m[1]), Number(m[2]) - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}
