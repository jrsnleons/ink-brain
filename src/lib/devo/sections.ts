// Pure helpers shared by the stores: which writing pages a devotional gets.
import {
  DEVO_LONG_HEIGHT,
  DEVO_PAGE_WIDTH,
  DEVO_QUESTION_HEIGHT,
  type ApplicationItem,
  type DevoSection,
  type ImportedDevotional,
} from "@/lib/data/types";

export type DevoPageSpec = { index: number; width: number; height: number };

/** Writing sections in page order: each question, then reflect, then prayer. */
export function buildSections(questions: string[]): DevoSection[] {
  const sections: DevoSection[] = questions.map((_, i) => ({
    key: `q${i + 1}`,
    kind: "question",
    label: `Question ${i + 1}`,
    page_index: i,
  }));
  sections.push({ key: "reflect", kind: "reflect", label: "Reflect", page_index: questions.length });
  sections.push({ key: "prayer", kind: "prayer", label: "Prayer", page_index: questions.length + 1 });
  return sections;
}

/** Page size for a section (question pages start shorter; reflect and prayer start long). */
export function pageSpecs(sections: DevoSection[]): DevoPageSpec[] {
  return sections.map((s) => ({
    index: s.page_index,
    width: DEVO_PAGE_WIDTH,
    height: s.kind === "question" ? DEVO_QUESTION_HEIGHT : DEVO_LONG_HEIGHT,
  }));
}

export function noteTitleFor(d: Pick<ImportedDevotional, "title" | "passage_ref">): string {
  return d.title.trim() || d.passage_ref.trim() || "Devotional";
}

/** Normalise application items (string ids, trimmed text, boolean done). Blank items are kept so a user can add a row and type later. */
export function cleanApplication(items: ApplicationItem[]): ApplicationItem[] {
  return items.map((i) => ({ id: String(i.id), text: String(i.text ?? ""), done: !!i.done }));
}
