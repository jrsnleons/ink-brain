import { getStore, type Note } from "@/lib/data";
import { journalTitle, setDearGod } from "./journal";

/** A new journal entry: sepia, lined, titled with today's date. */
export async function createJournalNote(dearGod: boolean): Promise<Note> {
  const note = await getStore().createNote({ type: "journal", title: journalTitle(), paper: "sepia", pattern: "lined" });
  if (dearGod) setDearGod(note.id, true);
  return note;
}
