import { createStore, del, get, set, values, type UseStore } from "idb-keyval";
import type { Note, Notebook, NotesStore, Page } from "./types";

type Stores = { notebooks: UseStore; notes: UseStore; pages: UseStore };

const now = () => new Date().toISOString();

/** On-device store backed by IndexedDB (one object store per entity). */
export class LocalStore implements NotesStore {
  readonly kind = "local" as const;
  private stores: Stores | null = null;

  constructor(private dbName = "inkbrain") {}

  // Each idb-keyval store lives in its own database so we never need an
  // upgrade step to add object stores.
  private s(): Stores {
    if (!this.stores) {
      this.stores = {
        notebooks: createStore(`${this.dbName}-notebooks`, "kv"),
        notes: createStore(`${this.dbName}-notes`, "kv"),
        pages: createStore(`${this.dbName}-pages`, "kv"),
      };
    }
    return this.stores;
  }

  async listNotebooks(): Promise<Notebook[]> {
    const all = await values<Notebook>(this.s().notebooks);
    return all.sort((a, b) => a.name.localeCompare(b.name));
  }

  async createNotebook(input: Omit<Notebook, "id">): Promise<Notebook> {
    const nb: Notebook = { ...input, id: crypto.randomUUID() };
    await set(nb.id, nb, this.s().notebooks);
    return nb;
  }

  async listNotes(opts?: { notebookId?: string; limit?: number }): Promise<Note[]> {
    let all = await values<Note>(this.s().notes);
    if (opts?.notebookId) all = all.filter((n) => n.notebook_id === opts.notebookId);
    all.sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0));
    return opts?.limit ? all.slice(0, opts.limit) : all;
  }

  async getNote(id: string): Promise<Note | null> {
    return (await get<Note>(id, this.s().notes)) ?? null;
  }

  async createNote(
    input: Pick<Note, "type" | "title" | "paper" | "pattern"> & Partial<Pick<Note, "notebook_id" | "video_url">>,
  ): Promise<Note> {
    const t = now();
    const note: Note = {
      id: crypto.randomUUID(),
      notebook_id: input.notebook_id ?? null,
      type: input.type,
      title: input.title,
      paper: input.paper,
      pattern: input.pattern,
      video_url: input.video_url ?? null,
      created_at: t,
      updated_at: t,
    };
    await set(note.id, note, this.s().notes);
    return note;
  }

  async updateNote(
    id: string,
    patch: Partial<Pick<Note, "title" | "paper" | "pattern" | "notebook_id">>,
  ): Promise<Note> {
    const existing = await this.getNote(id);
    if (!existing) throw new Error("Note not found");
    const next: Note = { ...existing, ...patch, updated_at: now() };
    await set(id, next, this.s().notes);
    return next;
  }

  async deleteNote(id: string): Promise<void> {
    const pages = await this.listPages(id);
    await Promise.all(pages.map((p) => del(p.id, this.s().pages)));
    await del(id, this.s().notes);
  }

  async listPages(noteId: string): Promise<Page[]> {
    const all = await values<Page>(this.s().pages);
    return all.filter((p) => p.note_id === noteId).sort((a, b) => a.index - b.index);
  }

  async savePage(page: Omit<Page, "id"> & { id?: string }): Promise<Page> {
    const existing = (await this.listPages(page.note_id)).find((p) => p.index === page.index);
    const saved: Page = {
      id: existing?.id ?? page.id ?? crypto.randomUUID(),
      note_id: page.note_id,
      index: page.index,
      strokes: page.strokes,
      width: page.width,
      height: page.height,
    };
    await set(saved.id, saved, this.s().pages);
    const note = await this.getNote(page.note_id);
    if (note) await set(note.id, { ...note, updated_at: now() }, this.s().notes);
    return saved;
  }
}
