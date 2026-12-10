// Link bookkeeping on top of the stores: keep the links table in step with [[wikilinks]] in block text,
// rewrite links when a note is renamed, accept AI suggestions, find unlinked mentions.
// Works with any NotesStore + KnowledgeStore (LocalStore in tests and local mode, SupabaseStore online).
import type { Block, KnowledgeStore, Link, Note, NotesStore, SearchStore } from "@/lib/data/types";
import {
  appendWikilink,
  candidatesOf,
  ensureWikilink,
  findMentions,
  linksTo,
  normTitle,
  parseWikilinks,
  rewriteLinkTitle,
  sanitizeTitle,
  unlinkTitle,
  type Mention,
  type WikiLink,
} from "./parse";

export type LinkStore = NotesStore & KnowledgeStore;

// ---------------------------------------------------------------------------
// Title resolution
// ---------------------------------------------------------------------------

export type TitleIndex = Map<string, Note>;

/** Notes by normalised title. When titles repeat, the most recently updated note wins (input is newest first). */
export function buildTitleIndex(notes: Note[]): TitleIndex {
  const index: TitleIndex = new Map();
  for (const n of notes) {
    const key = normTitle(n.title);
    if (key && !index.has(key)) index.set(key, n);
  }
  return index;
}

/** The note a link points at, trying the whole target ("C# notes") before the part before "#". */
export function resolveWith(index: TitleIndex, link: Pick<WikiLink, "full" | "target">): Note | null {
  for (const c of candidatesOf(link)) {
    const hit = index.get(normTitle(c));
    if (hit) return hit;
  }
  return null;
}

/** Find one note by exact (case-insensitive) title through the store's title search. */
export async function findNoteByTitle(store: LinkStore, title: string): Promise<Note | null> {
  const want = normTitle(title);
  if (!want) return null;
  // Search on the longest plain word: titles that hold brackets or pipes are not substrings of the sanitised link text.
  const token = sanitizeTitle(title).split(" ").sort((a, b) => b.length - a.length)[0] ?? title.trim();
  const found = await store.searchNotes(token, 100);
  return found.find((n) => normTitle(n.title) === want) ?? null;
}

async function resolveLinkViaStore(store: LinkStore, link: WikiLink, cache: Map<string, Note | null>): Promise<Note | null> {
  for (const c of candidatesOf(link)) {
    const key = normTitle(c);
    if (!cache.has(key)) cache.set(key, await findNoteByTitle(store, c));
    const hit = cache.get(key);
    if (hit) return hit;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Syncing the links table with block text
// ---------------------------------------------------------------------------

export type SyncPlan = { create: string[]; remove: string[] };

/**
 * Pure diff. `existing` are the link rows of this block. A row is removed only when the previous text linked
 * to its note and the new text no longer does, so links added another way (older manual links) are never touched.
 * `resolve` maps a parsed link to a note id (or null when it does not resolve).
 */
export function planLinkSync(args: {
  prevText: string;
  nextText: string;
  existing: Pick<Link, "id" | "to_note_id">[];
  resolve(link: WikiLink): string | null;
}): SyncPlan {
  const ids = (text: string) => {
    const out = new Set<string>();
    for (const l of parseWikilinks(text)) {
      const id = args.resolve(l);
      if (id) out.add(id);
    }
    return out;
  };
  const before = ids(args.prevText);
  const after = ids(args.nextText);
  const have = new Set(args.existing.flatMap((l) => (l.to_note_id ? [l.to_note_id] : [])));
  const create = [...after].filter((id) => !have.has(id));
  const remove = args.existing.filter((l) => l.to_note_id && before.has(l.to_note_id) && !after.has(l.to_note_id)).map((l) => l.id);
  return { create, remove };
}

/** Make the links table match the wikilinks in a block's new text. Returns true when a row was added or removed. */
export async function syncBlockLinks(
  store: LinkStore,
  block: { id: string; note_id: string },
  prevText: string,
  nextText: string,
): Promise<boolean> {
  if (prevText === nextText && !nextText.includes("[[")) return false;
  const cache = new Map<string, Note | null>();
  const resolved = new Map<string, string | null>();
  for (const l of [...parseWikilinks(prevText), ...parseWikilinks(nextText)]) {
    if (!resolved.has(l.raw)) resolved.set(l.raw, (await resolveLinkViaStore(store, l, cache))?.id ?? null);
  }
  const existing = (await store.listLinks(block.note_id)).filter((l) => l.from_block_id === block.id);
  const plan = planLinkSync({
    prevText,
    nextText,
    existing,
    resolve: (l) => resolved.get(l.raw) ?? null,
  });
  for (const to of plan.create) await store.createLink({ from_block_id: block.id, to_note_id: to, to_block_id: null });
  for (const id of plan.remove) await store.deleteLink(id);
  return plan.create.length + plan.remove.length > 0;
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

/** A quick note with just a title: dotted paper, so it is ready to write on. */
export function createQuickNote(store: LinkStore, title: string): Promise<Note> {
  return store.createNote({ type: "quick", title: sanitizeTitle(title) || "Untitled", paper: "white", pattern: "dotted" });
}

/** Rewrite [[Old]] -> [[New]] in every block that links to the note. Returns how many blocks changed. */
export async function rewriteLinksOnRename(store: LinkStore, noteId: string, oldTitle: string, newTitle: string): Promise<number> {
  if (!normTitle(oldTitle) || !normTitle(newTitle) || normTitle(oldTitle) === normTitle(newTitle)) return 0;
  const backlinks = await store.listBacklinks(noteId);
  let changed = 0;
  for (const b of backlinks) {
    const next = rewriteLinkTitle(b.block.text, oldTitle, newTitle);
    if (next === b.block.text) continue;
    await store.updateBlock(b.block.id, { text: next });
    changed++;
  }
  return changed;
}

// ---------------------------------------------------------------------------
// Suggestions and block actions
// ---------------------------------------------------------------------------

/**
 * The user accepted "Link to “Title”?". Creates the note when it does not exist, writes [[Title]] into the
 * text (around the first mention when there is one), removes the suggestion and creates the link.
 */
export async function acceptLinkSuggestion(
  store: LinkStore,
  block: Block,
  title: string,
): Promise<{ note: Note; created: boolean; text: string }> {
  let note = await findNoteByTitle(store, title);
  const created = !note;
  if (!note) note = await createQuickNote(store, title);
  const text = ensureWikilink(block.text, note.title);
  const rest = block.suggested_links.filter((t) => normTitle(t) !== normTitle(title));
  await store.updateBlock(block.id, { text, suggested_links: rest });
  await syncBlockLinks(store, block, block.text, text);
  return { note, created, text };
}

export async function dismissLinkSuggestion(store: LinkStore, block: Block, title: string): Promise<void> {
  const rest = block.suggested_links.filter((t) => normTitle(t) !== normTitle(title));
  if (rest.length !== block.suggested_links.length) await store.updateBlock(block.id, { suggested_links: rest });
}

/** Link a block to a note from a picker: appends [[Title]] to its text (an ink-only block has none to edit) and creates the link. */
export async function linkBlockToNote(store: LinkStore, block: Block, note: Note): Promise<string> {
  const text = appendWikilink(block.text, note.title);
  if (text !== block.text) await store.updateBlock(block.id, { text });
  await syncBlockLinks(store, block, block.text, text);
  // A link to a note whose title cannot be written in brackets (or a pre-existing row) still gets its row.
  const has = (await store.listLinks(block.note_id)).some((l) => l.from_block_id === block.id && l.to_note_id === note.id);
  if (!has) await store.createLink({ from_block_id: block.id, to_note_id: note.id, to_block_id: null });
  return text;
}

/** Remove a link row and the [[Title]] brackets that produce it, so the next save does not bring it back. */
export async function unlinkBlockFromNote(store: LinkStore, block: Block, link: Link, noteTitle: string | null): Promise<void> {
  await store.deleteLink(link.id);
  if (!noteTitle) return;
  const text = unlinkTitle(block.text, noteTitle);
  if (text !== block.text) await store.updateBlock(block.id, { text });
}

// ---------------------------------------------------------------------------
// Unlinked mentions
// ---------------------------------------------------------------------------

export type UnlinkedMention = {
  block: Block;
  note_id: string;
  note_title: string;
  note_type: Note["type"];
  mentions: Mention[];
};

/** Blocks in other notes whose text contains this note's title as plain words and do not link to it. */
export async function findUnlinkedMentions(
  store: LinkStore,
  search: SearchStore,
  note: Pick<Note, "id" | "title">,
): Promise<UnlinkedMention[]> {
  const title = sanitizeTitle(note.title);
  if (title.length < 2 || normTitle(title) === "untitled") return [];
  const hits = (await search.search(title, { limit: 100 })).filter((h) => h.kind === "block" && h.block_id && h.note_id !== note.id);
  if (hits.length === 0) return [];
  const meta = new Map(hits.map((h) => [h.block_id as string, h]));
  const [blocks, backlinks] = await Promise.all([store.getBlocks([...meta.keys()]), store.listBacklinks(note.id)]);
  const linked = new Set(backlinks.map((b) => b.block.id));
  const out: UnlinkedMention[] = [];
  for (const block of blocks) {
    const hit = meta.get(block.id);
    if (!hit || linked.has(block.id) || linksTo(block.text, note.title)) continue;
    const mentions = findMentions(block.text, title);
    if (mentions.length === 0) continue;
    out.push({ block, note_id: hit.note_id, note_title: hit.note_title, note_type: hit.note_type, mentions });
  }
  return out;
}

/** The user tapped "Link" on an unlinked mention: wrap the first plain occurrence and create the link row. */
export async function linkUnlinkedMention(store: LinkStore, block: Block, note: Pick<Note, "id" | "title">): Promise<string> {
  const text = ensureWikilink(block.text, note.title);
  if (text !== block.text) await store.updateBlock(block.id, { text });
  const has = (await store.listLinks(block.note_id)).some((l) => l.from_block_id === block.id && l.to_note_id === note.id);
  if (!has) await store.createLink({ from_block_id: block.id, to_note_id: note.id, to_block_id: null });
  return text;
}

/**
 * A note was given this title: blocks that already write [[Title]] but had no note to point at get their link row now.
 * Returns how many rows were created.
 */
export async function linkPendingMentions(store: LinkStore, search: SearchStore, note: Pick<Note, "id" | "title">): Promise<number> {
  const title = sanitizeTitle(note.title);
  if (!title) return 0;
  const hits = (await search.search(title, { limit: 100 })).filter((h) => h.kind === "block" && h.block_id && h.note_id !== note.id);
  if (hits.length === 0) return 0;
  const blocks = (await store.getBlocks([...new Set(hits.map((h) => h.block_id as string))])).filter((b) => linksTo(b.text, title));
  const have = new Map<string, Set<string>>();
  let created = 0;
  for (const b of blocks) {
    if (!have.has(b.note_id)) {
      have.set(b.note_id, new Set((await store.listLinks(b.note_id)).filter((l) => l.to_note_id === note.id).map((l) => l.from_block_id)));
    }
    if (have.get(b.note_id)!.has(b.id)) continue;
    await store.createLink({ from_block_id: b.id, to_note_id: note.id, to_block_id: null });
    created++;
  }
  return created;
}

/**
 * Decides when a title change counts as a rename. The editor feeds it the title as typed; it only acts when the
 * change is committed (blur, Enter, leaving the note, or the title resting for a while), always compares against the
 * last COMMITTED title (never an in-between state such as "Serm"), and never renames to an empty title.
 */
export type TitleCommitter = {
  /** The last committed (saved and rewritten-for) title. */
  readonly committed: string;
  /** Persisting the title is the caller's job; this rewrites the links. Returns the committed title, or null when nothing changed. */
  commit(current: string): Promise<string | null>;
};

export function createTitleCommitter(store: LinkStore & SearchStore, noteId: string, initial: string): TitleCommitter {
  let committed = initial;
  return {
    get committed() {
      return committed;
    },
    async commit(current: string) {
      const next = sanitizeTitle(current);
      if (!next || normTitle(next) === normTitle(committed)) {
        // an empty title never renames; a change of case or spacing only needs its new spelling remembered
        if (next && next !== committed) committed = next;
        return null;
      }
      const old = committed;
      committed = next;
      await afterTitleSaved(store, { id: noteId, title: next }, old);
      return next;
    },
  };
}

/** Call after a note's title was saved: rewrites links that used the old title and resolves links that wait for the new one. */
export async function afterTitleSaved(
  store: LinkStore & SearchStore,
  note: Pick<Note, "id" | "title">,
  oldTitle: string,
): Promise<{ rewritten: number; linked: number }> {
  const rewritten = await rewriteLinksOnRename(store, note.id, oldTitle, note.title).catch(() => 0);
  const linked = await linkPendingMentions(store, store, note).catch(() => 0);
  return { rewritten, linked };
}
