// TEMPORARY: in-memory NotesStore used only when getStore() throws (before the
// data layer lands). Remove after integration.
import type { Note, NotesStore, Notebook, Page } from "@/lib/data/types";

const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

export function createDevStore(): NotesStore {
  const notes = new Map<string, Note>();
  const pages = new Map<string, Page[]>();
  const notebooks: Notebook[] = [];

  notes.set("demo", {
    id: "demo",
    notebook_id: null,
    type: "journal",
    title: "Demo note",
    paper: "sepia",
    pattern: "lined",
    video_url: null,
    created_at: now(),
    updated_at: now(),
  });

  return {
    kind: "local",
    async listNotebooks() {
      return notebooks;
    },
    async createNotebook(input) {
      const nb = { id: uid(), ...input };
      notebooks.push(nb);
      return nb;
    },
    async listNotes() {
      return [...notes.values()];
    },
    async getNote(id) {
      return notes.get(id) ?? null;
    },
    async createNote(input) {
      const n: Note = {
        id: uid(),
        notebook_id: input.notebook_id ?? null,
        video_url: input.video_url ?? null,
        type: input.type,
        title: input.title,
        paper: input.paper,
        pattern: input.pattern,
        created_at: now(),
        updated_at: now(),
      };
      notes.set(n.id, n);
      return n;
    },
    async updateNote(id, patch) {
      const cur = notes.get(id);
      if (!cur) throw new Error("note not found");
      const next = { ...cur, ...patch, updated_at: now() };
      notes.set(id, next);
      return next;
    },
    async deleteNote(id) {
      notes.delete(id);
      pages.delete(id);
    },
    async listPages(noteId) {
      return [...(pages.get(noteId) ?? [])].sort((a, b) => a.index - b.index);
    },
    async savePage(page) {
      const list = pages.get(page.note_id) ?? [];
      const existing = list.find((p) => p.index === page.index);
      const saved: Page = { ...page, id: existing?.id ?? page.id ?? uid() };
      pages.set(page.note_id, [...list.filter((p) => p.index !== page.index), saved]);
      return saved;
    },
  };
}
