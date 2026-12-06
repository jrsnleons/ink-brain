import { getStore, type Note } from "@/lib/data";
import { journalTitle, setDearGod } from "./journal";

/** A new journal entry: sepia, dotted, titled with today's date. */
export async function createJournalNote(dearGod: boolean): Promise<Note> {
  const note = await getStore().createNote({ type: "journal", title: journalTitle(), paper: "sepia", pattern: "dotted" });
  if (dearGod) setDearGod(note.id, true);
  return note;
}
