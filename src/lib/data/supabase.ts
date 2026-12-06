import type { SupabaseClient } from "@supabase/supabase-js";
import type { Note, Notebook, NotesStore, Page } from "./types";

const NOTEBOOK_COLS = "id,name,default_paper,default_pattern";
const NOTE_COLS = "id,notebook_id,type,title,paper,pattern,video_url,created_at,updated_at";
const PAGE_COLS = "id,note_id,index,strokes,width,height";

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new Error(error.message);
}

/** Supabase-backed store. Rows are scoped to the signed-in user by RLS. */
export class SupabaseStore implements NotesStore {
  readonly kind = "supabase" as const;

  constructor(private db: SupabaseClient) {}

  async listNotebooks(): Promise<Notebook[]> {
    const { data, error } = await this.db.from("notebooks").select(NOTEBOOK_COLS).order("name");
    fail(error);
    return (data ?? []) as Notebook[];
  }

  async createNotebook(input: Omit<Notebook, "id">): Promise<Notebook> {
    const { data, error } = await this.db.from("notebooks").insert(input).select(NOTEBOOK_COLS).single();
    fail(error);
    return data as Notebook;
  }

  async listNotes(opts?: { notebookId?: string; limit?: number }): Promise<Note[]> {
    let q = this.db.from("notes").select(NOTE_COLS).order("updated_at", { ascending: false });
    if (opts?.notebookId) q = q.eq("notebook_id", opts.notebookId);
    if (opts?.limit) q = q.limit(opts.limit);
    const { data, error } = await q;
    fail(error);
    return (data ?? []) as Note[];
  }

  async getNote(id: string): Promise<Note | null> {
    const { data, error } = await this.db.from("notes").select(NOTE_COLS).eq("id", id).maybeSingle();
    fail(error);
    return (data as Note | null) ?? null;
  }

  async createNote(
    input: Pick<Note, "type" | "title" | "paper" | "pattern"> & Partial<Pick<Note, "notebook_id" | "video_url">>,
  ): Promise<Note> {
    const { data, error } = await this.db
      .from("notes")
      .insert({
        type: input.type,
        title: input.title,
        paper: input.paper,
        pattern: input.pattern,
        notebook_id: input.notebook_id ?? null,
        video_url: input.video_url ?? null,
      })
      .select(NOTE_COLS)
      .single();
    fail(error);
    return data as Note;
  }

  async updateNote(
    id: string,
    patch: Partial<Pick<Note, "title" | "paper" | "pattern" | "notebook_id">>,
  ): Promise<Note> {
    const { data, error } = await this.db.from("notes").update(patch).eq("id", id).select(NOTE_COLS).single();
    fail(error);
    return data as Note;
  }

  async deleteNote(id: string): Promise<void> {
    // Pages are removed by ON DELETE CASCADE.
    const { error } = await this.db.from("notes").delete().eq("id", id);
    fail(error);
  }

  async listPages(noteId: string): Promise<Page[]> {
    const { data, error } = await this.db.from("pages").select(PAGE_COLS).eq("note_id", noteId).order("index");
    fail(error);
    return (data ?? []) as Page[];
  }

  async savePage(page: Omit<Page, "id"> & { id?: string }): Promise<Page> {
    const row = {
      ...(page.id ? { id: page.id } : {}),
      note_id: page.note_id,
      index: page.index,
      strokes: page.strokes,
      width: Math.round(page.width),
      height: Math.round(page.height),
    };
    const { data, error } = await this.db
      .from("pages")
      .upsert(row, { onConflict: "note_id,index" })
      .select(PAGE_COLS)
      .single();
    fail(error);
    // Bump the note so it sorts first in listNotes.
    const bump = await this.db.from("notes").update({ updated_at: new Date().toISOString() }).eq("id", page.note_id);
    fail(bump.error);
    return data as Page;
  }
}
