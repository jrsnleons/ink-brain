import type { PaperId, PatternId } from "@/lib/paper";
import type { Stroke } from "@/lib/ink/types";

export type NoteType = "journal" | "freeform" | "video" | "webclip" | "quick";

export type Notebook = {
  id: string;
  name: string;
  default_paper: PaperId;
  default_pattern: PatternId;
};

export type Note = {
  id: string;
  notebook_id: string | null;
  type: NoteType;
  title: string;
  paper: PaperId;
  pattern: PatternId;
  video_url: string | null;
  created_at: string;
  updated_at: string;
};

export type Page = {
  id: string;
  note_id: string;
  index: number;
  strokes: Stroke[];
  width: number;
  height: number;
};

/** Storage used by the UI. Implemented locally (IndexedDB) and by Supabase. */
export interface NotesStore {
  readonly kind: "local" | "supabase";
  listNotebooks(): Promise<Notebook[]>;
  createNotebook(input: Omit<Notebook, "id">): Promise<Notebook>;
  listNotes(opts?: { notebookId?: string; limit?: number }): Promise<Note[]>;
  getNote(id: string): Promise<Note | null>;
  createNote(input: Pick<Note, "type" | "title" | "paper" | "pattern"> & Partial<Pick<Note, "notebook_id" | "video_url">>): Promise<Note>;
  updateNote(id: string, patch: Partial<Pick<Note, "title" | "paper" | "pattern" | "notebook_id">>): Promise<Note>;
  deleteNote(id: string): Promise<void>;
  listPages(noteId: string): Promise<Page[]>;
  /** Upsert by (note_id, index). */
  savePage(page: Omit<Page, "id"> & { id?: string }): Promise<Page>;
}
