import { tagKey } from "@/lib/blocks";
import { sanitizeTitle } from "@/lib/links/parse";
import { createStore, del, get, set, values, type UseStore } from "idb-keyval";
import {
  DEFAULT_SETTINGS,
  type ApplicationItem,
  type Block,
  type BlockInput,
  type Devotional,
  type DevotionalStore,
  type ImportedDevotional,
  type KnowledgeStore,
  type Link,
  type Note,
  type Notebook,
  type NotesStore,
  type Page,
  type Backlink,
  type BibleTranslation,
  type NoteEdge,
  type Prayer,
  type PrayerStatus,
  type PrayerStore,
  type SearchHit,
  type SearchStore,
  type Settings,
  type NoteType,
  type Tag,
  type TaggedBlock,
  type VerseRef,
  type VerseRefInput,
} from "./types";
import {
  cleanCategory,
  cleanPrayerText,
  distinctCategories,
  isOnThisDay,
  sortNotesNewestFirst,
  sortPrayers,
  validateVerseRef,
} from "./prayerUtil";
import { fold, matchText, queryTerms } from "./searchUtil";
import { foldEdges } from "./linkUtil";
import { buildSections, cleanApplication, noteTitleFor, pageSpecs } from "@/lib/devo/sections";
import type { PaperId, PatternId } from "@/lib/paper";

type Stores = {
  notebooks: UseStore;
  notes: UseStore;
  pages: UseStore;
  blocks: UseStore;
  tags: UseStore;
  blockTags: UseStore;
  links: UseStore;
  settings: UseStore;
  prayers: UseStore;
  verseRefs: UseStore;
  devotionals: UseStore;
};
type BlockTag = { block_id: string; tag_id: string };

const now = () => new Date().toISOString();

/** Notes saved before the layout field existed have none: that means a normal page. */
const withLayout = (n: Note): Note => (n.layout === undefined ? { ...n, layout: null } : n);

/** On-device store backed by IndexedDB (one object store per entity). */
export class LocalStore implements NotesStore, KnowledgeStore, PrayerStore, SearchStore, DevotionalStore {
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
        prayers: createStore(`${this.dbName}-prayers`, "kv"),
        verseRefs: createStore(`${this.dbName}-verse_refs`, "kv"),
        devotionals: createStore(`${this.dbName}-devotionals`, "kv"),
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
    let all = (await values<Note>(this.s().notes)).map(withLayout);
    if (opts?.notebookId) all = all.filter((n) => n.notebook_id === opts.notebookId);
    all.sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0));
    return opts?.limit ? all.slice(0, opts.limit) : all;
  }

  async getNote(id: string): Promise<Note | null> {
    const n = await get<Note>(id, this.s().notes);
    return n ? withLayout(n) : null;
  }

  async createNote(
    input: Pick<Note, "type" | "title" | "paper" | "pattern"> & Partial<Pick<Note, "notebook_id" | "video_url" | "layout">>,
  ): Promise<Note> {
    const t = now();
    const note: Note = {
      id: crypto.randomUUID(),
      notebook_id: input.notebook_id ?? null,
      type: input.type,
      title: sanitizeTitle(input.title),
      paper: input.paper,
      pattern: input.pattern,
      video_url: input.video_url ?? null,
      layout: input.layout ?? null,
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
    // A title cannot hold brackets or pipes (a link could never name it): they become spaces.
    if (patch.title !== undefined) patch = { ...patch, title: sanitizeTitle(patch.title) };
    const next: Note = { ...existing, ...patch, updated_at: now() };
    await set(id, next, this.s().notes);
    // Links to a renamed note are rewritten by the editor when the rename is committed (see createTitleCommitter).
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
    // The devotional row goes with its note (cascade in Supabase).
    const devos = await values<Devotional>(this.s().devotionals);
    await Promise.all(devos.filter((d) => d.note_id === id).map((d) => del(d.id, this.s().devotionals)));
    await del(id, this.s().notes);
  }

  // ---- Devotionals ----

  async createDevotional(
    from: ImportedDevotional,
    opts?: { paper?: PaperId; pattern?: PatternId },
  ): Promise<{ note: Note; devotional: Devotional }> {
    const existing = await this.findDevotionalBySource(from.source_id);
    if (existing) {
      const note = await this.getNote(existing.note_id);
      if (note) return { note, devotional: existing };
    }
    const note = await this.createNote({
      type: "devotional",
      title: noteTitleFor(from),
      paper: opts?.paper ?? "sepia",
      pattern: opts?.pattern ?? "dotted",
    });
    const sections = buildSections(from.questions);
    for (const spec of pageSpecs(sections)) {
      await this.savePage({ note_id: note.id, index: spec.index, strokes: [], width: spec.width, height: spec.height });
    }
    const t = now();
    const devotional: Devotional = {
      id: crypto.randomUUID(),
      note_id: note.id,
      source_id: from.source_id,
      source_url: from.source_url,
      title: from.title,
      devo_date: from.date,
      passage_ref: from.passage_ref,
      passage: from.passage,
      questions: from.questions,
      reading: from.reading,
      site_prayer: from.site_prayer,
      sections,
      application: [],
      created_at: t,
      updated_at: t,
    };
    await set(devotional.id, devotional, this.s().devotionals);
    return { note, devotional };
  }

  async getDevotionalByNote(noteId: string): Promise<Devotional | null> {
    const all = await values<Devotional>(this.s().devotionals);
    return all.find((d) => d.note_id === noteId) ?? null;
  }

  async listDevotionals(limit?: number): Promise<Devotional[]> {
    const all = await values<Devotional>(this.s().devotionals);
    all.sort((a, b) => {
      const da = a.devo_date ?? "";
      const db = b.devo_date ?? "";
      if (da !== db) return da < db ? 1 : -1;
      return a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0;
    });
    return limit ? all.slice(0, limit) : all;
  }

  async findDevotionalBySource(sourceId: string): Promise<Devotional | null> {
    const all = await values<Devotional>(this.s().devotionals);
    return all.find((d) => d.source_id === sourceId) ?? null;
  }

  async updateApplication(devotionalId: string, items: ApplicationItem[]): Promise<Devotional> {
    const existing = await get<Devotional>(devotionalId, this.s().devotionals);
    if (!existing) throw new Error("Devotional not found");
    const next: Devotional = { ...existing, application: cleanApplication(items), updated_at: now() };
    await set(devotionalId, next, this.s().devotionals);
    return next;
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
    const [bts, links, refs, prayers] = await Promise.all([
      values<BlockTag>(this.s().blockTags),
      values<Link>(this.s().links),
      values<VerseRef>(this.s().verseRefs),
      values<Prayer>(this.s().prayers),
    ]);
    await Promise.all([
      // Verse refs cascade; prayers survive with block_id = null (ON DELETE SET NULL in Supabase).
      ...refs.filter((r) => gone.has(r.block_id)).map((r) => del(r.id, this.s().verseRefs)),
      ...prayers
        .filter((p) => p.block_id !== null && gone.has(p.block_id))
        .map((p) => set(p.id, { ...p, block_id: null }, this.s().prayers)),
      ...bts.filter((bt) => gone.has(bt.block_id)).map((bt) => del(btKey(bt.block_id, bt.tag_id), this.s().blockTags)),
      ...links
        .filter((l) => gone.has(l.from_block_id) || (l.to_block_id !== null && gone.has(l.to_block_id)))
        .map((l) => del(l.id, this.s().links)),
      ...ids.map((id) => del(id, this.s().blocks)),
    ]);
  }

  async listBlocks(noteId: string): Promise<Block[]> {
    const all = await values<Block>(this.s().blocks);
    return all.filter((b) => b.note_id === noteId).map(withDefaults).sort(byOrder);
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
        ? {
            ...withDefaults(prev),
            bbox: input.bbox,
            text: input.text,
            order: input.order,
            suggested_tags: [...input.suggested_tags],
            suggested_prayer: (input.suggested_prayer ?? false) && !prev.is_prayer,
            suggested_links: [...(input.suggested_links ?? [])],
            updated_at: t,
          }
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
            suggested_prayer: input.suggested_prayer ?? false,
            suggested_links: [...(input.suggested_links ?? [])],
            created_at: t,
            updated_at: t,
          };
      await set(block.id, block, this.s().blocks);
      out.push(block);
    }
    await this.touchNote(noteId);
    return out.sort(byOrder);
  }

  async getBlocks(ids: string[]): Promise<Block[]> {
    const found = await Promise.all(ids.map((id) => get<Block>(id, this.s().blocks)));
    return found.filter((b): b is Block => Boolean(b)).map(withDefaults);
  }

  async updateBlock(
    id: string,
    patch: Partial<Pick<Block, "text" | "suggested_tags" | "suggested_links" | "is_prayer">>,
  ): Promise<Block> {
    const existing = await get<Block>(id, this.s().blocks);
    if (!existing) throw new Error("Block not found");
    const next: Block = { ...withDefaults(existing), ...patch, updated_at: now() };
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
    const clean = name.normalize("NFC").trim();
    if (!clean) throw new Error("Tag name is empty");
    const key = tagKey(clean);
    const hit = (await values<Tag>(this.s().tags)).find((t) => tagKey(t.name) === key);
    if (hit) return hit;
    const tag: Tag = { id: crypto.randomUUID(), name: clean, color };
    await set(tag.id, tag, this.s().tags);
    return tag;
  }

  async renameTag(id: string, name: string): Promise<Tag> {
    const clean = name.normalize("NFC").trim();
    if (!clean) throw new Error("Tag name is empty");
    const all = await values<Tag>(this.s().tags);
    const existing = all.find((t) => t.id === id);
    if (!existing) throw new Error("Tag not found");
    if (all.some((t) => t.id !== id && tagKey(t.name) === tagKey(clean))) {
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
    const blocks = (await values<Block>(this.s().blocks)).filter((b) => ids.has(b.id)).map(withDefaults);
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

  async listBacklinks(noteId: string): Promise<Backlink[]> {
    const [links, blocks, notes] = await Promise.all([
      values<Link>(this.s().links),
      values<Block>(this.s().blocks),
      this.listNotes(),
    ]);
    const mine = new Set(blocks.filter((b) => b.note_id === noteId).map((b) => b.id));
    const blockById = new Map(blocks.map((b) => [b.id, b]));
    const noteById = new Map(notes.map((n) => [n.id, n]));
    const out = new Map<string, Backlink>();
    for (const l of links) {
      const hitsNote = l.to_note_id === noteId;
      const hitsBlock = l.to_block_id !== null && mine.has(l.to_block_id);
      if (!hitsNote && !hitsBlock) continue;
      const from = blockById.get(l.from_block_id);
      if (!from || from.note_id === noteId) continue;
      const src = noteById.get(from.note_id);
      if (!src) continue;
      const prev = out.get(from.id);
      // A block that links to the note itself wins over one that links to a block inside it.
      if (prev && (prev.to_block_id === null || hitsBlock)) continue;
      out.set(from.id, {
        link_id: l.id,
        block: withDefaults(from),
        note_id: src.id,
        note_title: src.title,
        note_type: src.type,
        to_block_id: hitsNote ? null : l.to_block_id,
      });
    }
    return [...out.values()].sort((a, b) => {
      const na = noteById.get(a.note_id)!.updated_at;
      const nb = noteById.get(b.note_id)!.updated_at;
      if (na !== nb) return na < nb ? 1 : -1;
      return a.note_id === b.note_id ? a.block.order - b.block.order : a.note_id < b.note_id ? -1 : 1;
    });
  }

  async listNoteEdges(): Promise<NoteEdge[]> {
    const [links, blocks] = await Promise.all([values<Link>(this.s().links), values<Block>(this.s().blocks)]);
    const noteOf = new Map(blocks.map((b) => [b.id, b.note_id]));
    const rows = links.map((l) => ({
      from: noteOf.get(l.from_block_id) ?? null,
      to: l.to_note_id ?? (l.to_block_id ? (noteOf.get(l.to_block_id) ?? null) : null),
    }));
    return foldEdges(rows);
  }

  async searchNotes(query: string, limit = 10): Promise<Note[]> {
    const q = fold(query.trim());
    const notes = await this.listNotes();
    return notes.filter((n) => !q || fold(n.title).includes(q)).slice(0, limit);
  }

  // -------------------------------------------------------------------------
  // Phase 4: search (client-side, same rules as the Postgres search_notes function)
  // -------------------------------------------------------------------------
  async search(query: string, opts?: { limit?: number; type?: NoteType }): Promise<SearchHit[]> {
    const terms = queryTerms(query);
    if (terms.length === 0) return [];
    const [notes, blocks] = await Promise.all([this.listNotes(), values<Block>(this.s().blocks)]);
    const byId = new Map(notes.filter((n) => !opts?.type || n.type === opts.type).map((n) => [n.id, n]));
    const hits: SearchHit[] = [];

    for (const n of byId.values()) {
      const text = n.title.trim() ? n.title : (n.video_url ?? "");
      const m = matchText(text, terms) ?? matchText(`${n.title} ${n.video_url ?? ""}`, terms);
      if (!m) continue;
      hits.push({
        kind: "note",
        note_id: n.id,
        note_title: n.title,
        note_type: n.type,
        block_id: null,
        snippet: m.snippet,
        video_time_s: null,
        updated_at: n.updated_at,
        rank: 2 + Math.min(m.hits, 5) * 0.1,
      });
    }
    for (const b of blocks) {
      const n = byId.get(b.note_id);
      if (!n || !b.text) continue;
      const m = matchText(b.text, terms);
      if (!m) continue;
      hits.push({
        kind: "block",
        note_id: n.id,
        note_title: n.title,
        note_type: n.type,
        block_id: b.id,
        snippet: m.snippet,
        video_time_s: b.video_time_s ?? null,
        updated_at: n.updated_at,
        rank: 1 + Math.min(m.hits, 5) * 0.1,
      });
    }
    hits.sort((a, b) => b.rank - a.rank || (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0));
    return hits.slice(0, Math.max(1, Math.min(opts?.limit ?? 30, 100)));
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
  // -------------------------------------------------------------------------
  // PrayerStore
  // -------------------------------------------------------------------------

  private async getPrayer(id: string): Promise<Prayer> {
    const p = await get<Prayer>(id, this.s().prayers);
    if (!p) throw new Error("Prayer not found");
    return p;
  }

  private async savePrayer(p: Prayer): Promise<Prayer> {
    const next = { ...p, updated_at: now() };
    await set(next.id, next, this.s().prayers);
    return next;
  }

  async listPrayers(opts?: { status?: PrayerStatus; category?: string }): Promise<Prayer[]> {
    let all = await values<Prayer>(this.s().prayers);
    if (opts?.status) all = all.filter((p) => p.status === opts.status);
    if (opts?.category) {
      const want = opts.category.trim().toLowerCase();
      all = all.filter((p) => p.category?.toLowerCase() === want);
    }
    return sortPrayers(all);
  }

  async createPrayer(input: { text: string; category?: string | null; block_id?: string | null }): Promise<Prayer> {
    const text = cleanPrayerText(input.text);
    const blockId = input.block_id ?? null;
    let block: Block | undefined;
    if (blockId) {
      block = await get<Block>(blockId, this.s().blocks);
      if (!block) throw new Error("Block not found");
    }
    const t = now();
    const prayer: Prayer = {
      id: crypto.randomUUID(),
      block_id: blockId,
      text,
      category: cleanCategory(input.category),
      status: "open",
      answered_at: null,
      answer_note: null,
      prayed_count: 0,
      created_at: t,
      updated_at: t,
    };
    await set(prayer.id, prayer, this.s().prayers);
    if (block) {
      await set(block.id, { ...withDefaults(block), is_prayer: true, suggested_prayer: false, updated_at: t }, this.s().blocks);
    }
    return prayer;
  }

  async updatePrayer(id: string, patch: Partial<Pick<Prayer, "text" | "category">>): Promise<Prayer> {
    const p = await this.getPrayer(id);
    return this.savePrayer({
      ...p,
      text: patch.text === undefined ? p.text : cleanPrayerText(patch.text),
      category: patch.category === undefined ? p.category : cleanCategory(patch.category),
    });
  }

  async markAnswered(id: string, answer_note?: string | null): Promise<Prayer> {
    const p = await this.getPrayer(id);
    return this.savePrayer({ ...p, status: "answered", answered_at: now(), answer_note: answer_note?.trim() || null });
  }

  async reopenPrayer(id: string): Promise<Prayer> {
    const p = await this.getPrayer(id);
    return this.savePrayer({ ...p, status: "open", answered_at: null });
  }

  async incrementPrayed(id: string): Promise<Prayer> {
    const p = await this.getPrayer(id);
    return this.savePrayer({ ...p, prayed_count: p.prayed_count + 1 });
  }

  async deletePrayer(id: string): Promise<void> {
    const p = await get<Prayer>(id, this.s().prayers);
    if (!p) return;
    await del(id, this.s().prayers);
    if (p.block_id) {
      const b = await get<Block>(p.block_id, this.s().blocks);
      if (b) await set(b.id, { ...withDefaults(b), is_prayer: false, updated_at: now() }, this.s().blocks);
    }
  }

  async listPrayerCategories(): Promise<string[]> {
    // Oldest first, so the spelling the user used first wins the dedupe.
    const all = (await values<Prayer>(this.s().prayers)).sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
    return distinctCategories(all.map((p) => p.category));
  }

  async dismissPrayerSuggestion(blockId: string): Promise<void> {
    const b = await get<Block>(blockId, this.s().blocks);
    if (!b) throw new Error("Block not found");
    await set(b.id, { ...withDefaults(b), suggested_prayer: false, updated_at: now() }, this.s().blocks);
  }

  async listVerseRefs(noteId: string): Promise<VerseRef[]> {
    const ids = new Set((await this.listBlocks(noteId)).map((b) => b.id));
    return (await values<VerseRef>(this.s().verseRefs))
      .filter((r) => ids.has(r.block_id))
      .sort((a, b) => a.book - b.book || a.chapter - b.chapter || a.verse_from - b.verse_from);
  }

  async setBlockVerseRefs(blockId: string, refs: VerseRefInput[]): Promise<VerseRef[]> {
    if (!(await get<Block>(blockId, this.s().blocks))) throw new Error("Block not found");
    refs.forEach(validateVerseRef);
    const old = (await values<VerseRef>(this.s().verseRefs)).filter((r) => r.block_id === blockId);
    await Promise.all(old.map((r) => del(r.id, this.s().verseRefs)));
    const out: VerseRef[] = refs.map((r) => ({
      id: crypto.randomUUID(),
      block_id: blockId,
      book: r.book,
      chapter: r.chapter,
      verse_from: r.verse_from,
      verse_to: r.verse_to,
    }));
    await Promise.all(out.map((r) => set(r.id, r, this.s().verseRefs)));
    return out;
  }

  async onThisDay(date: Date): Promise<Note[]> {
    const all = await values<Note>(this.s().notes);
    return sortNotesNewestFirst(all.filter((n) => isOnThisDay(n.created_at, date)));
  }

  async getBibleTranslation(): Promise<BibleTranslation> {
    return (await get<BibleTranslation>("bible_translation", this.s().settings)) ?? "NKJV";
  }

  async setBibleTranslation(t: BibleTranslation): Promise<void> {
    await set("bible_translation", t, this.s().settings);
  }
}

const withDefaults = (b: Block): Block => ({
  ...b,
  suggested_prayer: b.suggested_prayer ?? false,
  suggested_links: b.suggested_links ?? [],
});

const btKey = (blockId: string, tagId: string) => `${blockId}:${tagId}`;
const byOrder = (a: Block, b: Block) => a.order - b.order || (a.created_at < b.created_at ? -1 : 1);
