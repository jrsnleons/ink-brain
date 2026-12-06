import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_SETTINGS,
  type Block,
  type BlockInput,
  type KnowledgeStore,
  type Link,
  type Note,
  type Notebook,
  type NotesStore,
  type NoteType,
  type Page,
  type Settings,
  type Tag,
  type TaggedBlock,
} from "./types";

const NOTEBOOK_COLS = "id,name,default_paper,default_pattern";
const NOTE_COLS = "id,notebook_id,type,title,paper,pattern,video_url,created_at,updated_at";
const PAGE_COLS = "id,note_id,index,strokes,width,height";
const BLOCK_COLS =
  'id,note_id,page_id,bbox,text,ink_ref,video_time_s,is_prayer,"order",suggested_tags,created_at,updated_at';
const TAG_COLS = "id,name,color";
const LINK_COLS = "id,from_block_id,to_note_id,to_block_id";

/** Escape user text for use inside an ILIKE pattern. */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

type BlockRow = Omit<Block, "video_time_s"> & { video_time_s: number | string | null };
const toBlock = (r: BlockRow): Block => ({
  ...r,
  video_time_s: r.video_time_s === null ? null : Number(r.video_time_s),
  suggested_tags: r.suggested_tags ?? [],
});

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new Error(error.message);
}

/** Supabase-backed store. Rows are scoped to the signed-in user by RLS. */
export class SupabaseStore implements NotesStore, KnowledgeStore {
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
    const { data: found, error: e1 } = await this.db.from("blocks").select("id").eq("page_id", pageId);
    fail(e1);
    const existing = new Set((found ?? []).map((r: { id: string }) => r.id));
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

  async updateBlock(id: string, patch: Partial<Pick<Block, "text" | "suggested_tags" | "is_prayer">>): Promise<Block> {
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
    let q = this.db.from("tags").select(TAG_COLS).ilike("name", escapeLike(name));
    if (excludeId) q = q.neq("id", excludeId);
    const { data, error } = await q.limit(1);
    fail(error);
    return ((data ?? [])[0] as Tag | undefined) ?? null;
  }

  async createTag(name: string, color: string | null = null): Promise<Tag> {
    const clean = name.trim();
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
    const clean = name.trim();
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

  async searchNotes(query: string, limit = 10): Promise<Note[]> {
    let q = this.db.from("notes").select(NOTE_COLS).order("updated_at", { ascending: false }).limit(limit);
    const text = query.trim();
    if (text) q = q.ilike("title", `%${escapeLike(text)}%`);
    const { data, error } = await q;
    fail(error);
    return (data ?? []) as Note[];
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
}
