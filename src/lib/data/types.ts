import type { PaperId, PatternId } from "@/lib/paper";
import type { Stroke } from "@/lib/ink/types";

export type NoteType = "journal" | "freeform" | "video" | "webclip" | "quick" | "devotional";

export type NoteLayout = "page" | "freeform";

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
  /** Video notes only: "freeform" writes on an endless canvas. null (or missing, from older saves) means a normal page. */
  layout: NoteLayout | null;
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
  createNote(input: Pick<Note, "type" | "title" | "paper" | "pattern"> & Partial<Pick<Note, "notebook_id" | "video_url" | "layout">>): Promise<Note>;
  updateNote(id: string, patch: Partial<Pick<Note, "title" | "paper" | "pattern" | "notebook_id">>): Promise<Note>;
  deleteNote(id: string): Promise<void>;
  listPages(noteId: string): Promise<Page[]>;
  /** Upsert by (note_id, index). */
  savePage(page: Omit<Page, "id"> & { id?: string }): Promise<Page>;
}

// ---------------------------------------------------------------------------
// Phase 2: blocks (recognised text), tags, links, settings
// ---------------------------------------------------------------------------

/** Rectangle in page units (same coordinate space as strokes). */
export type BBox = { x: number; y: number; w: number; h: number };

/** One paragraph or line group recognised on a page. */
export type Block = {
  id: string;
  note_id: string;
  page_id: string | null;
  bbox: BBox | null;
  text: string;
  ink_ref: string | null;
  video_time_s: number | null;
  is_prayer: boolean;
  order: number;
  /** Tag names the AI suggested. Never applied until the user accepts one. */
  suggested_tags: string[];
  /** The AI thinks this block is a prayer request. A hint only; a prayer exists only after the user taps. */
  suggested_prayer: boolean;
  /** Note titles the writer marked as links ([[Title]]) in handwriting. Pending until the user accepts one. */
  suggested_links: string[];
  created_at: string;
  updated_at: string;
};

export type BlockInput = Pick<Block, "bbox" | "text" | "order" | "suggested_tags"> & {
  /** Defaults to false when omitted. */
  suggested_prayer?: boolean;
  /** Defaults to [] when omitted. */
  suggested_links?: string[];
  /** Keep an existing block's id (and its tags/links) when re-reading a page. */
  id?: string;
};

export type Tag = { id: string; name: string; color: string | null };

export type Link = {
  id: string;
  from_block_id: string;
  to_note_id: string | null;
  to_block_id: string | null;
};

export type Settings = {
  /** Ask before sending a journal page to the AI. Default true. */
  ask_before_ai_journal: boolean;
  /** Read pages automatically a few seconds after writing stops. Default false. */
  auto_read: boolean;
};

export const DEFAULT_SETTINGS: Settings = { ask_before_ai_journal: true, auto_read: false };

export type TaggedBlock = Block & { note_title: string; note_type: NoteType };

/** A block in another note that links to a note (or to one of its blocks). */
export type Backlink = {
  link_id: string;
  /** The block that holds the link. */
  block: Block;
  note_id: string;
  note_title: string;
  note_type: NoteType;
  /** Set when the link points at one block of the note instead of the whole note. */
  to_block_id: string | null;
};

/** One note-to-note edge for the graph (links between blocks are folded into their notes). */
export type NoteEdge = { from_note_id: string; to_note_id: string; count: number };

/** Blocks, tags, links and settings. Implemented by LocalStore and SupabaseStore. */
export interface KnowledgeStore {
  listBlocks(noteId: string): Promise<Block[]>;
  /** Replace all blocks of one page. Inputs with an existing id keep that block (and its tags/links). */
  replacePageBlocks(noteId: string, pageId: string, blocks: BlockInput[]): Promise<Block[]>;
  updateBlock(id: string, patch: Partial<Pick<Block, "text" | "suggested_tags" | "suggested_links" | "is_prayer">>): Promise<Block>;
  /** Blocks by id (missing ids are skipped). */
  getBlocks(ids: string[]): Promise<Block[]>;

  listTags(): Promise<(Tag & { count: number })[]>;
  createTag(name: string, color?: string | null): Promise<Tag>;
  renameTag(id: string, name: string): Promise<Tag>;
  deleteTag(id: string): Promise<void>;
  /** tag ids per block for one note */
  listBlockTags(noteId: string): Promise<Record<string, string[]>>;
  setBlockTags(blockId: string, tagIds: string[]): Promise<void>;
  listBlocksByTag(tagId: string): Promise<TaggedBlock[]>;

  listLinks(noteId: string): Promise<Link[]>;
  createLink(input: Omit<Link, "id">): Promise<Link>;
  deleteLink(id: string): Promise<void>;
  /** Blocks in OTHER notes that link to this note, or to one of its blocks. One entry per source block, newest note first. */
  listBacklinks(noteId: string): Promise<Backlink[]>;
  /** Every link folded to note-to-note edges (self links skipped), for the graph. */
  listNoteEdges(): Promise<NoteEdge[]>;
  /** Notes whose title contains the query (case-insensitive), for the link picker. */
  searchNotes(query: string, limit?: number): Promise<Note[]>;

  getSettings(): Promise<Settings>;
  updateSettings(patch: Partial<Settings>): Promise<Settings>;
}

// ---------------------------------------------------------------------------
// Phase 3: prayers, verse references, "On this day"
// ---------------------------------------------------------------------------

export type BibleTranslation = "KJV" | "NKJV" | "NIV" | "ESV" | "NLT";

export type PrayerStatus = "open" | "answered";

export type Prayer = {
  id: string;
  block_id: string | null;
  text: string;
  category: string | null;
  status: PrayerStatus;
  answered_at: string | null;
  answer_note: string | null;
  prayed_count: number;
  created_at: string;
  updated_at: string;
};

/** Verse reference attached to a block. book = 1..66 (Genesis = 1, Revelation = 66). */
export type VerseRef = {
  id: string;
  block_id: string;
  book: number;
  chapter: number;
  verse_from: number;
  verse_to: number;
};

export type VerseRefInput = Omit<VerseRef, "id" | "block_id">;

export type PhaseThreeSettings = {
  bible_translation: BibleTranslation; // default "NKJV"
};

/** Prayers, verse refs and "On this day". Implemented by LocalStore and SupabaseStore. */
export interface PrayerStore {
  listPrayers(opts?: { status?: PrayerStatus; category?: string }): Promise<Prayer[]>;
  /** Creating from a block also sets that block's is_prayer = true and clears its prayer suggestion. */
  createPrayer(input: { text: string; category?: string | null; block_id?: string | null }): Promise<Prayer>;
  updatePrayer(id: string, patch: Partial<Pick<Prayer, "text" | "category">>): Promise<Prayer>;
  markAnswered(id: string, answer_note?: string | null): Promise<Prayer>;
  reopenPrayer(id: string): Promise<Prayer>;
  incrementPrayed(id: string): Promise<Prayer>;
  /** Deleting also sets the linked block's is_prayer = false. */
  deletePrayer(id: string): Promise<void>;
  listPrayerCategories(): Promise<string[]>;
  /** The user dismissed the AI's "sounds like a prayer request" hint for this block. */
  dismissPrayerSuggestion(blockId: string): Promise<void>;

  listVerseRefs(noteId: string): Promise<VerseRef[]>;
  setBlockVerseRefs(blockId: string, refs: VerseRefInput[]): Promise<VerseRef[]>;

  /** Notes created on this month/day in earlier years, newest first. */
  onThisDay(date: Date): Promise<Note[]>;

  getBibleTranslation(): Promise<BibleTranslation>;
  setBibleTranslation(t: BibleTranslation): Promise<void>;
}

// ---------------------------------------------------------------------------
// Phase 4: search and "Ask your notes"
// ---------------------------------------------------------------------------

export type SearchHit = {
  kind: "block" | "note";
  note_id: string;
  note_title: string;
  note_type: NoteType;
  block_id: string | null;
  /** Matching text with the matched terms wrapped in U+E000 / U+E001 (see MARK_START in searchUtil) for highlighting. */
  snippet: string;
  /** Watch & write: video time of the block, when known. */
  video_time_s: number | null;
  updated_at: string;
  rank: number;
};

export interface SearchStore {
  /** Full-text search over block text and note titles (and video URLs for video notes). Empty query → []. */
  search(query: string, opts?: { limit?: number; type?: NoteType }): Promise<SearchHit[]>;
}

// ---------------------------------------------------------------------------
// Devotionals (imported daily devotional with writing pages)
// ---------------------------------------------------------------------------

/** One passage chunk of a devotional, with its verse text from bolls.life. Same shape as bible/types Passage. */
export type DevoPassage = {
  ref: VerseRefInput;
  translation: BibleTranslation;
  label: string;
  verses: { verse: number; text: string }[];
};

/** What the importer gives the store (the /api/devo payload without display-only fields). */
export type ImportedDevotional = {
  source_id: string;
  source_url: string;
  title: string;
  /** YYYY-MM-DD, or null when unknown. */
  date: string | null;
  passage_ref: string;
  passage: DevoPassage[];
  questions: string[];
  reading: string[];
  site_prayer: string | null;
};

/** A writing page of the devotional note: one per question, then reflect, then prayer. */
export type DevoSection = {
  /** "q1", "q2", ..., "reflect", "prayer" */
  key: string;
  kind: "question" | "reflect" | "prayer";
  label: string;
  page_index: number;
};

export type ApplicationItem = { id: string; text: string; done: boolean };

export type Devotional = {
  id: string;
  note_id: string;
  source_id: string | null;
  source_url: string | null;
  title: string;
  devo_date: string | null;
  passage_ref: string | null;
  passage: DevoPassage[];
  questions: string[];
  reading: string[];
  site_prayer: string | null;
  sections: DevoSection[];
  application: ApplicationItem[];
  created_at: string;
  updated_at: string;
};

/** Page geometry for devotional writing pages. Pages grow as the user writes (the UI handles growth). */
export const DEVO_PAGE_WIDTH = 1000;
export const DEVO_QUESTION_HEIGHT = 700;
export const DEVO_LONG_HEIGHT = 1414;

/** Implemented by LocalStore and SupabaseStore. */
export interface DevotionalStore {
  /**
   * Creates the note (type "devotional", sepia, dotted by default), one empty page per writing
   * section in order (each question, then reflect, then prayer) and the devotionals row.
   * If this source_id was already imported, returns the existing note and devotional instead.
   */
  createDevotional(
    fromImport: ImportedDevotional,
    opts?: { paper?: PaperId; pattern?: PatternId },
  ): Promise<{ note: Note; devotional: Devotional }>;
  getDevotionalByNote(noteId: string): Promise<Devotional | null>;
  /** Newest devotional date first (undated last). */
  listDevotionals(limit?: number): Promise<Devotional[]>;
  findDevotionalBySource(sourceId: string): Promise<Devotional | null>;
  updateApplication(devotionalId: string, items: ApplicationItem[]): Promise<Devotional>;
}
