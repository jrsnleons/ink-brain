import { createStore, del, get, set, values, type UseStore } from "idb-keyval";
import {
  DEFAULT_SETTINGS,
  type Block,
  type BlockInput,
  type KnowledgeStore,
  type Link,
  type Note,
  type Notebook,
  type NotesStore,
  type Page,
  type Settings,
  type Tag,
  type TaggedBlock,
} from "./types";

type Stores = {
  notebooks: UseStore;
  notes: UseStore;
  pages: UseStore;
  blocks: UseStore;
  tags: UseStore;
  blockTags: UseStore;
  links: UseStore;
  settings: UseStore;
};
type BlockTag = { block_id: string; tag_id: string };

const now = () => new Date().toISOString();

/** On-device store backed by IndexedDB (one object store per entity). */
export class LocalStore implements NotesStore, KnowledgeStore {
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
        blocks: createStore(`${this.dbName}-blocks`, "kv"),
        tags: createStore(`${this.dbName}-tags`, "kv"),
        blockTags: createStore(`${this.dbName}-block_tags`, "kv"),
        links: createStore(`${this.dbName}-links`, "kv"),
        settings: createStore(`${this.dbName}-settings`, "kv"),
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
    const blocks = await this.listBlocks(id);
    await this.removeBlocks(blocks.map((b) => b.id));
    // Links pointing at the deleted note (cascade in Supabase).
    const links = await values<Link>(this.s().links);
    await Promise.all(links.filter((l) => l.to_note_id === id).map((l) => del(l.id, this.s().links)));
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

  // -------------------------------------------------------------------------
  // KnowledgeStore
  // -------------------------------------------------------------------------

  private async touchNote(noteId: string): Promise<void> {
    const note = await this.getNote(noteId);
    if (note) await set(note.id, { ...note, updated_at: now() }, this.s().notes);
  }

  /** Delete blocks plus their tag rows and links (from or to). */
  private async removeBlocks(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const gone = new Set(ids);
    const [bts, links] = await Promise.all([
      values<BlockTag>(this.s().blockTags),
      values<Link>(this.s().links),
    ]);
    await Promise.all([
      ...bts.filter((bt) => gone.has(bt.block_id)).map((bt) => del(btKey(bt.block_id, bt.tag_id), this.s().blockTags)),
      ...links
        .filter((l) => gone.has(l.from_block_id) || (l.to_block_id !== null && gone.has(l.to_block_id)))
        .map((l) => del(l.id, this.s().links)),
      ...ids.map((id) => del(id, this.s().blocks)),
    ]);
  }

  async listBlocks(noteId: string): Promise<Block[]> {
    const all = await values<Block>(this.s().blocks);
    return all.filter((b) => b.note_id === noteId).sort(byOrder);
  }

  async replacePageBlocks(noteId: string, pageId: string, inputs: BlockInput[]): Promise<Block[]> {
    const existing = (await values<Block>(this.s().blocks)).filter((b) => b.page_id === pageId);
    const byId = new Map(existing.map((b) => [b.id, b]));
    const keep = new Set(inputs.flatMap((i) => (i.id && byId.has(i.id) ? [i.id] : [])));
    await this.removeBlocks(existing.filter((b) => !keep.has(b.id)).map((b) => b.id));
    const t = now();
    const out: Block[] = [];
    for (const input of inputs) {
      const prev = input.id ? byId.get(input.id) : undefined;
      const block: Block = prev
        ? { ...prev, bbox: input.bbox, text: input.text, order: input.order, suggested_tags: [...input.suggested_tags], updated_at: t }
        : {
            id: crypto.randomUUID(),
            note_id: noteId,
            page_id: pageId,
            bbox: input.bbox,
            text: input.text,
            ink_ref: null,
            video_time_s: null,
            is_prayer: false,
            order: input.order,
            suggested_tags: [...input.suggested_tags],
            created_at: t,
            updated_at: t,
          };
      await set(block.id, block, this.s().blocks);
      out.push(block);
    }
    await this.touchNote(noteId);
    return out.sort(byOrder);
  }

  async updateBlock(id: string, patch: Partial<Pick<Block, "text" | "suggested_tags" | "is_prayer">>): Promise<Block> {
    const existing = await get<Block>(id, this.s().blocks);
    if (!existing) throw new Error("Block not found");
    const next: Block = { ...existing, ...patch, updated_at: now() };
    await set(id, next, this.s().blocks);
    return next;
  }

  async listTags(): Promise<(Tag & { count: number })[]> {
    const [tags, bts] = await Promise.all([values<Tag>(this.s().tags), values<BlockTag>(this.s().blockTags)]);
    const counts = new Map<string, number>();
    for (const bt of bts) counts.set(bt.tag_id, (counts.get(bt.tag_id) ?? 0) + 1);
    return tags
      .map((t) => ({ ...t, count: counts.get(t.id) ?? 0 }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async createTag(name: string, color: string | null = null): Promise<Tag> {
    const clean = name.trim();
    if (!clean) throw new Error("Tag name is empty");
    const hit = (await values<Tag>(this.s().tags)).find((t) => t.name.toLowerCase() === clean.toLowerCase());
    if (hit) return hit;
    const tag: Tag = { id: crypto.randomUUID(), name: clean, color };
    await set(tag.id, tag, this.s().tags);
    return tag;
  }

  async renameTag(id: string, name: string): Promise<Tag> {
    const clean = name.trim();
    if (!clean) throw new Error("Tag name is empty");
    const all = await values<Tag>(this.s().tags);
    const existing = all.find((t) => t.id === id);
    if (!existing) throw new Error("Tag not found");
    if (all.some((t) => t.id !== id && t.name.toLowerCase() === clean.toLowerCase())) {
      throw new Error("A tag with that name already exists");
    }
    const next = { ...existing, name: clean };
    await set(id, next, this.s().tags);
    return next;
  }

  async deleteTag(id: string): Promise<void> {
    const bts = (await values<BlockTag>(this.s().blockTags)).filter((bt) => bt.tag_id === id);
    await Promise.all(bts.map((bt) => del(btKey(bt.block_id, bt.tag_id), this.s().blockTags)));
    await del(id, this.s().tags);
  }

  async listBlockTags(noteId: string): Promise<Record<string, string[]>> {
    const ids = new Set((await this.listBlocks(noteId)).map((b) => b.id));
    const out: Record<string, string[]> = {};
    for (const bt of await values<BlockTag>(this.s().blockTags)) {
      if (ids.has(bt.block_id)) (out[bt.block_id] ??= []).push(bt.tag_id);
    }
    return out;
  }

  async setBlockTags(blockId: string, tagIds: string[]): Promise<void> {
    if (!(await get<Block>(blockId, this.s().blocks))) throw new Error("Block not found");
    const want = new Set(tagIds);
    const have = (await values<BlockTag>(this.s().blockTags)).filter((bt) => bt.block_id === blockId);
    await Promise.all([
      ...have.filter((bt) => !want.has(bt.tag_id)).map((bt) => del(btKey(blockId, bt.tag_id), this.s().blockTags)),
      ...[...want]
        .filter((tid) => !have.some((bt) => bt.tag_id === tid))
        .map((tid) => set(btKey(blockId, tid), { block_id: blockId, tag_id: tid }, this.s().blockTags)),
    ]);
  }

  async listBlocksByTag(tagId: string): Promise<TaggedBlock[]> {
    const ids = new Set(
      (await values<BlockTag>(this.s().blockTags)).filter((bt) => bt.tag_id === tagId).map((bt) => bt.block_id),
    );
    const blocks = (await values<Block>(this.s().blocks)).filter((b) => ids.has(b.id));
    const notes = new Map((await values<Note>(this.s().notes)).map((n) => [n.id, n]));
    const out: TaggedBlock[] = [];
    for (const b of blocks) {
      const n = notes.get(b.note_id);
      if (n) out.push({ ...b, note_title: n.title, note_type: n.type });
    }
    return out.sort((a, b) => {
      const na = notes.get(a.note_id)!.created_at;
      const nb = notes.get(b.note_id)!.created_at;
      if (na !== nb) return na < nb ? 1 : -1;
      return a.note_id === b.note_id ? a.order - b.order : a.note_id < b.note_id ? -1 : 1;
    });
  }

  async listLinks(noteId: string): Promise<Link[]> {
    const ids = new Set((await this.listBlocks(noteId)).map((b) => b.id));
    return (await values<Link>(this.s().links)).filter((l) => ids.has(l.from_block_id));
  }

  async createLink(input: Omit<Link, "id">): Promise<Link> {
    if ((input.to_note_id === null ? 0 : 1) + (input.to_block_id === null ? 0 : 1) !== 1) {
      throw new Error("A link needs exactly one target");
    }
    if (!(await get<Block>(input.from_block_id, this.s().blocks))) throw new Error("Block not found");
    const link: Link = { id: crypto.randomUUID(), ...input };
    await set(link.id, link, this.s().links);
    return link;
  }

  async deleteLink(id: string): Promise<void> {
    await del(id, this.s().links);
  }

  async searchNotes(query: string, limit = 10): Promise<Note[]> {
    const q = query.trim().toLowerCase();
    const notes = await this.listNotes();
    return notes.filter((n) => !q || n.title.toLowerCase().includes(q)).slice(0, limit);
  }

  async getSettings(): Promise<Settings> {
    const stored = await get<Partial<Settings>>("settings", this.s().settings);
    return { ...DEFAULT_SETTINGS, ...stored };
  }

  async updateSettings(patch: Partial<Settings>): Promise<Settings> {
    const next = { ...(await this.getSettings()), ...patch };
    await set("settings", next, this.s().settings);
    return next;
  }
}

const btKey = (blockId: string, tagId: string) => `${blockId}:${tagId}`;
const byOrder = (a: Block, b: Block) => a.order - b.order || (a.created_at < b.created_at ? -1 : 1);
