// Turns an imported devotional into a note (idempotent per source id) and says where to open it. Browser only.
import { getDevotionalStore, type ImportedDevotional } from "@/lib/data";

export const DEVO_SITE = { name: "Living Word NRA", url: "https://devo.livingwordnra.com" } as const;

/** Keep only the fields the store takes (the API response also carries display-only fields). */
export function toImported(d: ImportedDevotional): ImportedDevotional {
  return {
    source_id: d.source_id,
    source_url: d.source_url,
    title: d.title,
    date: d.date,
    passage_ref: d.passage_ref,
    passage: d.passage,
    questions: d.questions,
    reading: d.reading,
    site_prayer: d.site_prayer,
  };
}

/** Create the devotional note, or return the one already made for this day. */
export async function startDevotional(d: ImportedDevotional): Promise<{ noteId: string; existed: boolean }> {
  const store = getDevotionalStore();
  const before = await store.findDevotionalBySource(d.source_id);
  const { note } = await store.createDevotional(toImported(d));
  return { noteId: note.id, existed: !!before };
}

export const noteHref = (noteId: string) => `/note/?id=${encodeURIComponent(noteId)}`;
