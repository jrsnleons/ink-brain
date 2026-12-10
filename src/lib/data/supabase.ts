import { tagKey } from "@/lib/blocks";
import { sanitizeTitle } from "@/lib/links/parse";
import type { SupabaseClient } from "@supabase/supabase-js";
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
  type NoteType,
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
import { foldEdges } from "./linkUtil";
import { buildSections, cleanApplication, noteTitleFor, pageSpecs } from "@/lib/devo/sections";
import type { PaperId, PatternId } from "@/lib/paper";

const NOTEBOOK_COLS = "id,name,default_paper,default_pattern";
const NOTE_COLS = "id,notebook_id,type,title,paper,pattern,video_url,layout,created_at,updated_at";
const PAGE_COLS = "id,note_id,index,strokes,width,height";
const BLOCK_COLS =
  'id,note_id,page_id,bbox,text,ink_ref,video_time_s,is_prayer,"order",suggested_tags,suggested_prayer,suggested_links,created_at,updated_at';
const TAG_COLS = "id,name,color";
const LINK_COLS = "id,from_block_id,to_note_id,to_block_id";
const PRAYER_COLS = "id,block_id,text,category,status,answered_at,answer_note,prayed_count,created_at,updated_at";
const DEVO_COLS =
  "id,note_id,source_id,source_url,title,devo_date,passage_ref,passage,questions,reading,site_prayer,sections,application,created_at,updated_at";
const VERSE_COLS = "id,block_id,book,chapter,verse_from,verse_to";

// verse_refs.book is text in the database ('43'); the app uses the number 1..66.
type VerseRefRow = Omit<VerseRef, "book"> & { book: string | number };
const toVerseRef = (r: VerseRefRow): VerseRef => ({
  id: r.id,
  block_id: r.block_id,
  book: Number(r.book),
  chapter: r.chapter,
  verse_from: r.verse_from,
  verse_to: r.verse_to,
});

/** Escape user text for use inside an ILIKE pattern. */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

type BlockRow = Omit<Block, "video_time_s"> & { video_time_s: number | string | null };
const toBlock = (r: BlockRow): Block => ({
  ...r,
  video_time_s: r.video_time_s === null ? null : Number(r.video_time_s),
  suggested_tags: r.suggested_tags ?? [],
  suggested_prayer: r.suggested_prayer ?? false,
  suggested_links: r.suggested_links ?? [],
});

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new Error(error.message);
}

/** Supabase-backed store. Rows are scoped to the signed-in user by RLS. */
export class SupabaseStore implements NotesStore, KnowledgeStore, PrayerStore, SearchStore, DevotionalStore {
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
    input: Pick<Note, "type" | "title" | "paper" | "pattern"> & Partial<Pick<Note, "notebook_id" | "video_url" | "layout">>,
  ): Promise<Note> {
    const { data, error } = await this.db
      .from("notes")
      .insert({
        type: input.type,
        title: sanitizeTitle(input.title),
        paper: input.paper,
        pattern: input.pattern,
        notebook_id: input.notebook_id ?? null,
        video_url: input.video_url ?? null,
        layout: input.layout ?? null,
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
    if (patch.title !== undefined) patch = { ...patch, title: sanitizeTitle(patch.title) };
    const { data, error } = await this.db.from("notes").update(patch).eq("id", id).select(NOTE_COLS).single();
    fail(error);
    // Links to a renamed note are rewritten by the editor when the rename is committed (see createTitleCommitter).
    return data as Note;
  }

  async deleteNote(id: string): Promise<void> {
    // Pages are removed by ON DELETE CASCADE.
    // The devotionals row is removed the same way.
    const { error } = await this.db.from("notes").delete().eq("id", id);
    fail(error);
  }

  // ---- Devotionals ----

  private toDevotional(r: Record<string, unknown>): Devotional {
    const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
    return {
      ...(r as unknown as Devotional),
      passage: arr(r.passage),
      questions: arr(r.questions),
      reading: arr(r.reading),
      sections: arr(r.sections),
      application: arr(r.application),
    };
  }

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
    try {
      const sections = buildSections(from.questions);
      const pageRows = pageSpecs(sections).map((p) => ({ note_id: note.id, index: p.index, strokes: [], width: p.width, height: p.height }));
      const pages = await this.db.from("pages").insert(pageRows);
      fail(pages.error);
      const { data, error } = await this.db
        .from("devotionals")
        .insert({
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
        })
        .select(DEVO_COLS)
        .single();
      fail(error);
      return { note, devotional: this.toDevotional(data as Record<string, unknown>) };
    } catch (e) {
      // Do not leave a half-made note behind.
      await this.db.from("notes").delete().eq("id", note.id);
      throw e;
    }
  }

  async getDevotionalByNote(noteId: string): Promise<Devotional | null> {
    const { data, error } = await this.db.from("devotionals").select(DEVO_COLS).eq("note_id", noteId).maybeSingle();
    fail(error);
    return data ? this.toDevotional(data as Record<string, unknown>) : null;
  }

  async listDevotionals(limit?: number): Promise<Devotional[]> {
    let q = this.db
      .from("devotionals")
      .select(DEVO_COLS)
      .order("devo_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false });
    if (limit) q = q.limit(limit);
    const { data, error } = await q;
    fail(error);
    return (data ?? []).map((r) => this.toDevotional(r as Record<string, unknown>));
  }

  async findDevotionalBySource(sourceId: string): Promise<Devotional | null> {
    const { data, error } = await this.db
      .from("devotionals")
      .select(DEVO_COLS)
      .eq("source_id", sourceId)
      .order("created_at")
      .limit(1)
      .maybeSingle();
    fail(error);
    return data ? this.toDevotional(data as Record<string, unknown>) : null;
  }

  async updateApplication(devotionalId: string, items: ApplicationItem[]): Promise<Devotional> {
    const { data, error } = await this.db
      .from("devotionals")
      .update({ application: cleanApplication(items) })
      .eq("id", devotionalId)
      .select(DEVO_COLS)
      .single();
    fail(error);
    return this.toDevotional(data as Record<string, unknown>);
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

  // -------------------------------------------------------------------------
  // KnowledgeStore
  // -------------------------------------------------------------------------

  private async touchNote(noteId: string): Promise<void> {
    const { error } = await this.db.from("notes").update({ updated_at: new Date().toISOString() }).eq("id", noteId);
    fail(error);
  }

  async listBlocks(noteId: string): Promise<Block[]> {
    const { data, error } = await this.db
      .from("blocks")
      .select(BLOCK_COLS)
      .eq("note_id", noteId)
      .order("order")
      .order("created_at");
    fail(error);
    return ((data ?? []) as unknown as BlockRow[]).map(toBlock);
  }

  async replacePageBlocks(noteId: string, pageId: string, inputs: BlockInput[]): Promise<Block[]> {
    const { data: found, error: e1 } = await this.db.from("blocks").select("id,is_prayer").eq("page_id", pageId);
    fail(e1);
    const rows = (found ?? []) as { id: string; is_prayer: boolean }[];
    const existing = new Set(rows.map((r) => r.id));
    const prayers = new Set(rows.filter((r) => r.is_prayer).map((r) => r.id));
    const keep = new Set(inputs.flatMap((i) => (i.id && existing.has(i.id) ? [i.id] : [])));
    const drop = [...existing].filter((id) => !keep.has(id));
    if (drop.length > 0) {
      // Cascades remove block_tags and links.
      const { error } = await this.db.from("blocks").delete().in("id", drop);
      fail(error);
    }
    const fields = (i: BlockInput) => ({
      bbox: i.bbox,
      text: i.text,
      order: i.order,
      suggested_tags: i.suggested_tags,
      // A block that is already a prayer needs no hint.
      suggested_prayer: (i.suggested_prayer ?? false) && !(i.id && prayers.has(i.id)),
      suggested_links: i.suggested_links ?? [],
    });
    const out: Block[] = [];
    const updates = inputs.filter((i) => i.id && keep.has(i.id));
    const results = await Promise.all(
      updates.map((i) => this.db.from("blocks").update(fields(i)).eq("id", i.id!).select(BLOCK_COLS).single()),
    );
    for (const r of results) {
      fail(r.error);
      out.push(toBlock(r.data as unknown as BlockRow));
    }
    const fresh = inputs.filter((i) => !(i.id && keep.has(i.id)));
    if (fresh.length > 0) {
      const { data, error } = await this.db
        .from("blocks")
        .insert(fresh.map((i) => ({ ...fields(i), note_id: noteId, page_id: pageId })))
        .select(BLOCK_COLS);
      fail(error);
      out.push(...((data ?? []) as unknown as BlockRow[]).map(toBlock));
    }
    await this.touchNote(noteId);
    return out.sort((a, b) => a.order - b.order);
  }

  async getBlocks(ids: string[]): Promise<Block[]> {
    if (ids.length === 0) return [];
    const out: Block[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await this.db.from("blocks").select(BLOCK_COLS).in("id", ids.slice(i, i + 100));
      fail(error);
      out.push(...((data ?? []) as unknown as BlockRow[]).map(toBlock));
    }
    return out;
  }

  async updateBlock(
    id: string,
    patch: Partial<Pick<Block, "text" | "suggested_tags" | "suggested_links" | "is_prayer">>,
  ): Promise<Block> {
    const { data, error } = await this.db.from("blocks").update(patch).eq("id", id).select(BLOCK_COLS).single();
    fail(error);
    return toBlock(data as unknown as BlockRow);
  }

  async listTags(): Promise<(Tag & { count: number })[]> {
    const { data, error } = await this.db.from("tags").select(`${TAG_COLS},block_tags(count)`).order("name");
    fail(error);
    const rows = (data ?? []) as unknown as (Tag & { block_tags: { count: number }[] })[];
    return rows
      .map(({ block_tags, ...t }) => ({ ...t, count: block_tags?.[0]?.count ?? 0 }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private async findTagByName(name: string, excludeId?: string): Promise<Tag | null> {
    // Compare NFC, and also the folded key (so a dotted capital I matches a plain i).
    const forms = [...new Set([name.normalize("NFC"), tagKey(name)])];
    for (const form of forms) {
      let q = this.db.from("tags").select(TAG_COLS).ilike("name", escapeLike(form));
      if (excludeId) q = q.neq("id", excludeId);
      const { data, error } = await q.limit(1);
      fail(error);
      const hit = ((data ?? [])[0] as Tag | undefined) ?? null;
      if (hit) return hit;
    }
    return null;
  }

  async createTag(name: string, color: string | null = null): Promise<Tag> {
    const clean = name.normalize("NFC").trim();
    if (!clean) throw new Error("Tag name is empty");
    const hit = await this.findTagByName(clean);
    if (hit) return hit;
    const { data, error } = await this.db.from("tags").insert({ name: clean, color }).select(TAG_COLS).single();
    if (error && (error as { code?: string }).code === "23505") {
      // Lost a race with another insert of the same name.
      const again = await this.findTagByName(clean);
      if (again) return again;
    }
    fail(error);
    return data as Tag;
  }

  async renameTag(id: string, name: string): Promise<Tag> {
    const clean = name.normalize("NFC").trim();
    if (!clean) throw new Error("Tag name is empty");
    if (await this.findTagByName(clean, id)) throw new Error("A tag with that name already exists");
    const { data, error } = await this.db.from("tags").update({ name: clean }).eq("id", id).select(TAG_COLS).single();
    fail(error);
    return data as Tag;
  }

  async deleteTag(id: string): Promise<void> {
    // block_tags rows are removed by ON DELETE CASCADE.
    const { error } = await this.db.from("tags").delete().eq("id", id);
    fail(error);
  }

  async listBlockTags(noteId: string): Promise<Record<string, string[]>> {
    const { data, error } = await this.db
      .from("block_tags")
      .select("block_id,tag_id,blocks!inner(note_id)")
      .eq("blocks.note_id", noteId);
    fail(error);
    const out: Record<string, string[]> = {};
    for (const r of (data ?? []) as unknown as { block_id: string; tag_id: string }[]) {
      (out[r.block_id] ??= []).push(r.tag_id);
    }
    return out;
  }

  async setBlockTags(blockId: string, tagIds: string[]): Promise<void> {
    const want = new Set(tagIds);
    const { data, error } = await this.db.from("block_tags").select("tag_id").eq("block_id", blockId);
    fail(error);
    const have = new Set((data ?? []).map((r: { tag_id: string }) => r.tag_id));
    const remove = [...have].filter((t) => !want.has(t));
    const add = [...want].filter((t) => !have.has(t));
    if (remove.length > 0) {
      const r = await this.db.from("block_tags").delete().eq("block_id", blockId).in("tag_id", remove);
      fail(r.error);
    }
    if (add.length > 0) {
      const r = await this.db.from("block_tags").insert(add.map((tag_id) => ({ block_id: blockId, tag_id })));
      fail(r.error);
    }
  }

  async listBlocksByTag(tagId: string): Promise<TaggedBlock[]> {
    const { data, error } = await this.db
      .from("block_tags")
      .select(`blocks!inner(${BLOCK_COLS},notes!inner(title,type,created_at))`)
      .eq("tag_id", tagId);
    fail(error);
    type Row = { blocks: BlockRow & { notes: { title: string; type: NoteType; created_at: string } } };
    const rows = ((data ?? []) as unknown as Row[]).map((r) => {
      const { notes, ...b } = r.blocks;
      return { block: { ...toBlock(b), note_title: notes.title, note_type: notes.type }, noteCreated: notes.created_at };
    });
    rows.sort((a, b) => {
      if (a.noteCreated !== b.noteCreated) return a.noteCreated < b.noteCreated ? 1 : -1;
      return a.block.note_id === b.block.note_id ? a.block.order - b.block.order : a.block.note_id < b.block.note_id ? -1 : 1;
    });
    return rows.map((r) => r.block);
  }

  async listLinks(noteId: string): Promise<Link[]> {
    // links has two foreign keys to blocks; name the one we filter through.
    const { data, error } = await this.db
      .from("links")
      .select(`${LINK_COLS},from:blocks!links_from_block_id_fkey!inner(note_id)`)
      .eq("from.note_id", noteId)
      .order("created_at");
    fail(error);
    return ((data ?? []) as unknown as Link[]).map((l) => ({
      id: l.id,
      from_block_id: l.from_block_id,
      to_note_id: l.to_note_id,
      to_block_id: l.to_block_id,
    }));
  }

  async createLink(input: Omit<Link, "id">): Promise<Link> {
    if ((input.to_note_id === null ? 0 : 1) + (input.to_block_id === null ? 0 : 1) !== 1) {
      throw new Error("A link needs exactly one target");
    }
    const { data, error } = await this.db
      .from("links")
      .insert({ from_block_id: input.from_block_id, to_note_id: input.to_note_id, to_block_id: input.to_block_id })
      .select(LINK_COLS)
      .single();
    fail(error);
    return data as Link;
  }

  async deleteLink(id: string): Promise<void> {
    const { error } = await this.db.from("links").delete().eq("id", id);
    fail(error);
  }

  async listBacklinks(noteId: string): Promise<Backlink[]> {
    const embed = `${LINK_COLS},from:blocks!links_from_block_id_fkey!inner(${BLOCK_COLS},notes!inner(id,title,type,updated_at))`;
    type Row = Link & { from: BlockRow & { notes: { id: string; title: string; type: NoteType; updated_at: string } } };
    const mine = (await this.listBlocks(noteId)).map((b) => b.id);
    const [direct, viaBlocks] = await Promise.all([
      this.db.from("links").select(embed).eq("to_note_id", noteId),
      mine.length > 0 ? this.db.from("links").select(embed).in("to_block_id", mine) : Promise.resolve({ data: [], error: null }),
    ]);
    fail(direct.error);
    fail(viaBlocks.error);
    const out = new Map<string, Backlink & { updated: string }>();
    const add = (rows: Row[], toNote: boolean) => {
      for (const r of rows) {
        if (r.from.note_id === noteId) continue;
        const prev = out.get(r.from.id);
        if (prev && prev.to_block_id === null) continue;
        out.set(r.from.id, {
          link_id: r.id,
          block: toBlock(r.from),
          note_id: r.from.notes.id,
          note_title: r.from.notes.title,
          note_type: r.from.notes.type,
          to_block_id: toNote ? null : r.to_block_id,
          updated: r.from.notes.updated_at,
        });
      }
    };
    add((viaBlocks.data ?? []) as unknown as Row[], false);
    add((direct.data ?? []) as unknown as Row[], true);
    return [...out.values()]
      .sort((a, b) =>
        a.updated !== b.updated ? (a.updated < b.updated ? 1 : -1) : a.note_id === b.note_id ? a.block.order - b.block.order : a.note_id < b.note_id ? -1 : 1,
      )
      .map((x) => ({
        link_id: x.link_id,
        block: x.block,
        note_id: x.note_id,
        note_title: x.note_title,
        note_type: x.note_type,
        to_block_id: x.to_block_id,
      }));
  }

  async listNoteEdges(): Promise<NoteEdge[]> {
    type Row = { to_note_id: string | null; from: { note_id: string } | null; to: { note_id: string } | null };
    const rows: Array<{ from: string | null; to: string | null }> = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await this.db
        .from("links")
        .select("to_note_id,from:blocks!links_from_block_id_fkey(note_id),to:blocks!links_to_block_id_fkey(note_id)")
        .order("created_at")
        .range(from, from + 999);
      fail(error);
      const page = (data ?? []) as unknown as Row[];
      for (const r of page) rows.push({ from: r.from?.note_id ?? null, to: r.to_note_id ?? r.to?.note_id ?? null });
      if (page.length < 1000) break;
    }
    return foldEdges(rows);
  }

  async searchNotes(query: string, limit = 10): Promise<Note[]> {
    let q = this.db.from("notes").select(NOTE_COLS).order("updated_at", { ascending: false }).limit(limit);
    const text = query.trim();
    if (text) q = q.ilike("title", `%${escapeLike(text)}%`);
    const { data, error } = await q;
    fail(error);
    return (data ?? []) as Note[];
  }

  async search(query: string, opts?: { limit?: number; type?: NoteType }): Promise<SearchHit[]> {
    if (!query.trim()) return [];
    const { data, error } = await this.db.rpc("search_notes", {
      q: query,
      max_results: opts?.limit ?? 30,
      note_type: opts?.type ?? null,
    });
    fail(error);
    type Row = Omit<SearchHit, "video_time_s" | "kind" | "note_type"> & {
      kind: string;
      note_type: string;
      video_time_s: number | string | null;
    };
    return ((data ?? []) as unknown as Row[]).map((r) => ({
      kind: r.kind === "note" ? "note" : "block",
      note_id: r.note_id,
      note_title: r.note_title,
      note_type: r.note_type as NoteType,
      block_id: r.block_id,
      snippet: r.snippet,
      video_time_s: r.video_time_s === null ? null : Number(r.video_time_s),
      updated_at: r.updated_at,
      rank: Number(r.rank),
    }));
  }

  async getSettings(): Promise<Settings> {
    const { data, error } = await this.db
      .from("user_settings")
      .select("ask_before_ai_journal,auto_read")
      .maybeSingle();
    fail(error);
    return { ...DEFAULT_SETTINGS, ...(data as Partial<Settings> | null) };
  }

  async updateSettings(patch: Partial<Settings>): Promise<Settings> {
    const next = { ...(await this.getSettings()), ...patch };
    // user_id defaults to auth.uid(), so the upsert conflicts on the caller's own row.
    const { data, error } = await this.db
      .from("user_settings")
      .upsert(next, { onConflict: "user_id" })
      .select("ask_before_ai_journal,auto_read")
      .single();
    fail(error);
    return { ...DEFAULT_SETTINGS, ...(data as Partial<Settings>) };
  }

  // -------------------------------------------------------------------------
  // PrayerStore
  // -------------------------------------------------------------------------

  async listPrayers(opts?: { status?: PrayerStatus; category?: string }): Promise<Prayer[]> {
    let q = this.db.from("prayers").select(PRAYER_COLS);
    if (opts?.status) q = q.eq("status", opts.status);
    // ilike without wildcards = case-insensitive exact match.
    if (opts?.category?.trim()) q = q.ilike("category", escapeLike(opts.category.trim()));
    const { data, error } = await q;
    fail(error);
    return sortPrayers((data ?? []) as Prayer[]);
  }

  async createPrayer(input: { text: string; category?: string | null; block_id?: string | null }): Promise<Prayer> {
    const text = cleanPrayerText(input.text);
    const blockId = input.block_id ?? null;
    const { data, error } = await this.db
      .from("prayers")
      .insert({ text, category: cleanCategory(input.category), block_id: blockId })
      .select(PRAYER_COLS)
      .single();
    fail(error);
    if (blockId) {
      const r = await this.db.from("blocks").update({ is_prayer: true, suggested_prayer: false }).eq("id", blockId);
      fail(r.error);
    }
    return data as Prayer;
  }

  private async patchPrayer(id: string, patch: Record<string, unknown>): Promise<Prayer> {
    const { data, error } = await this.db.from("prayers").update(patch).eq("id", id).select(PRAYER_COLS).single();
    fail(error);
    return data as Prayer;
  }

  async updatePrayer(id: string, patch: Partial<Pick<Prayer, "text" | "category">>): Promise<Prayer> {
    const row: Record<string, unknown> = {};
    if (patch.text !== undefined) row.text = cleanPrayerText(patch.text);
    if (patch.category !== undefined) row.category = cleanCategory(patch.category);
    return this.patchPrayer(id, row);
  }

  async markAnswered(id: string, answer_note?: string | null): Promise<Prayer> {
    return this.patchPrayer(id, {
      status: "answered",
      answered_at: new Date().toISOString(),
      answer_note: answer_note?.trim() || null,
    });
  }

  async reopenPrayer(id: string): Promise<Prayer> {
    // answer_note is kept on purpose.
    return this.patchPrayer(id, { status: "open", answered_at: null });
  }

  async incrementPrayed(id: string): Promise<Prayer> {
    // Read-modify-write: two devices tapping at the same instant can lose one
    // increment. Acceptable for a personal counter; an RPC would make it atomic.
    const { data, error } = await this.db.from("prayers").select("prayed_count").eq("id", id).single();
    fail(error);
    return this.patchPrayer(id, { prayed_count: ((data as { prayed_count: number }).prayed_count ?? 0) + 1 });
  }

  async deletePrayer(id: string): Promise<void> {
    const { data, error } = await this.db.from("prayers").select("block_id").eq("id", id).maybeSingle();
    fail(error);
    if (!data) return;
    const del = await this.db.from("prayers").delete().eq("id", id);
    fail(del.error);
    const blockId = (data as { block_id: string | null }).block_id;
    if (blockId) {
      const r = await this.db.from("blocks").update({ is_prayer: false }).eq("id", blockId);
      fail(r.error);
    }
  }

  async listPrayerCategories(): Promise<string[]> {
    const { data, error } = await this.db.from("prayers").select("category").not("category", "is", null).order("created_at");
    fail(error);
    return distinctCategories(((data ?? []) as { category: string | null }[]).map((r) => r.category));
  }

  async dismissPrayerSuggestion(blockId: string): Promise<void> {
    const { error } = await this.db.from("blocks").update({ suggested_prayer: false }).eq("id", blockId);
    fail(error);
  }

  async listVerseRefs(noteId: string): Promise<VerseRef[]> {
    // blocks!inner filters verse_refs to blocks of this note (one FK between the tables).
    const { data, error } = await this.db
      .from("verse_refs")
      .select(`${VERSE_COLS},blocks!inner(note_id)`)
      .eq("blocks.note_id", noteId);
    fail(error);
    type Row = VerseRefRow & { blocks: { note_id: string } };
    return ((data ?? []) as unknown as Row[])
      .sort(
        (a, b) =>
          Number(a.book) - Number(b.book) ||
          a.chapter - b.chapter ||
          a.verse_from - b.verse_from,
      )
      .map(toVerseRef);
  }

  async setBlockVerseRefs(blockId: string, refs: VerseRefInput[]): Promise<VerseRef[]> {
    refs.forEach(validateVerseRef);
    // Not atomic: delete then insert. A failed insert leaves the block with no refs.
    const d = await this.db.from("verse_refs").delete().eq("block_id", blockId);
    fail(d.error);
    if (refs.length === 0) return [];
    const { data, error } = await this.db
      .from("verse_refs")
      .insert(
        refs.map((r) => ({
          block_id: blockId,
          book: String(r.book),
          chapter: r.chapter,
          verse_from: r.verse_from,
          verse_to: r.verse_to,
        })),
      )
      .select(VERSE_COLS);
    fail(error);
    return ((data ?? []) as unknown as VerseRefRow[]).map(toVerseRef);
  }

  async onThisDay(date: Date): Promise<Note[]> {
    // Month/day must match in the device's local time, which SQL cannot do, so
    // fetch notes from before this year (paged past PostgREST's row cap) and filter here.
    const startOfYear = new Date(date.getFullYear(), 0, 1).toISOString();
    const out: Note[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await this.db
        .from("notes")
        .select(NOTE_COLS)
        .lt("created_at", startOfYear)
        .order("created_at", { ascending: false })
        .range(from, from + 999);
      fail(error);
      const rows = (data ?? []) as Note[];
      out.push(...rows.filter((n) => isOnThisDay(n.created_at, date)));
      if (rows.length < 1000) break;
    }
    return sortNotesNewestFirst(out);
  }

  async getBibleTranslation(): Promise<BibleTranslation> {
    const { data, error } = await this.db.from("user_settings").select("bible_translation").maybeSingle();
    fail(error);
    return (data as { bible_translation?: BibleTranslation } | null)?.bible_translation ?? "NKJV";
  }

  async setBibleTranslation(t: BibleTranslation): Promise<void> {
    // Upsert with only this column: other settings on an existing row are untouched,
    // and a new row gets the column defaults.
    const { error } = await this.db.from("user_settings").upsert({ bible_translation: t }, { onConflict: "user_id" });
    fail(error);
  }
}
