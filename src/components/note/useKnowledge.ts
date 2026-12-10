"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getKnowledgeStore,
  getPrayerStore,
  getStore,
  type BibleTranslation,
  type Block,
  type Link,
  type Note,
  type Tag,
  type VerseRef,
} from "@/lib/data";
import { normalizeTagName } from "@/lib/blocks";
import { clearDraft, stashDraft } from "@/lib/data/draftJournal";
import { withRetry } from "@/lib/data/retry";
import { findVerseRefs } from "@/lib/bible/parse";
import { sameRefs, uniqueRefs } from "@/lib/journal";
import { linkBus } from "@/lib/links/bus";
import {
  acceptLinkSuggestion as acceptLinkSuggestionFor,
  dismissLinkSuggestion as dismissLinkSuggestionFor,
  linkBlockToNote,
  syncBlockLinks,
  unlinkBlockFromNote,
  type LinkStore,
} from "@/lib/links/service";

export type TagWithCount = Tag & { count: number };

export interface Knowledge {
  /** Verse references per block id */
  verseRefs: Record<string, VerseRef[]>;
  translation: BibleTranslation;
  /** Prayer categories already in use */
  categories: string[];
  /** Find verse references in these blocks' text and store them (only when they changed). */
  syncVerseRefs(blocks: { id: string; text: string }[]): Promise<void>;
  trackPrayer(blockId: string, category: string | null): Promise<void>;
  dismissPrayer(blockId: string): Promise<void>;
  blocks: Block[];
  /** tag ids per block id */
  blockTags: Record<string, string[]>;
  tags: TagWithCount[];
  links: Link[];
  /** note id -> title, for the notes that blocks link to */
  linkTitles: Record<string, string>;
  reload(): Promise<void>;
  setText(blockId: string, text: string): void;
  flushText(): Promise<void>;
  acceptSuggestion(blockId: string, name: string): Promise<void>;
  dismissSuggestion(blockId: string, name: string): Promise<void>;
  removeTag(blockId: string, tagId: string): Promise<void>;
  addTag(blockId: string, rawName: string): Promise<void>;
  /** Link a paragraph to a note: appends [[Title]] to its text and creates the link. */
  linkNote(blockId: string, note: Note): Promise<void>;
  removeLink(linkId: string): Promise<void>;
  /** The user accepted a "Link to “Title”?" suggestion (creates the note when it does not exist). */
  acceptLinkSuggestion(blockId: string, title: string): Promise<void>;
  dismissLinkSuggestion(blockId: string, title: string): Promise<void>;
}

const TEXT_DELAY = 600;
/** After a save gave up, the text is tried again this much later (and at once on blur, hide or leaving). */
const RETRY_LATER = 15000;

/** Blocks, tags and links of one note, plus the actions the text view and block sheet use. */
export function useKnowledge(
  noteId: string,
  enabled: boolean,
  notify: (message: string) => void,
  /** Tells the editor's saved indicator that a paragraph save is being retried, gave up, or recovered. */
  onSaveState?: (s: "retrying" | "error" | "recovered") => void,
): Knowledge {
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [blockTags, setBlockTagsState] = useState<Record<string, string[]>>({});
  const [tags, setTags] = useState<TagWithCount[]>([]);
  const [links, setLinks] = useState<Link[]>([]);
  const [linkTitles, setLinkTitles] = useState<Record<string, string>>({});
  const [verseRefs, setVerseRefs] = useState<Record<string, VerseRef[]>>({});
  const [translation, setTranslation] = useState<BibleTranslation>("NKJV");
  const [categories, setCategories] = useState<string[]>([]);

  const blocksRef = useRef<Block[]>([]);
  /** Text of each block as last saved and synced to the links table (what the next edit is diffed against). */
  const savedText = useRef(new Map<string, string>());
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingText = useRef(new Map<string, { text: string; timer: ReturnType<typeof setTimeout> }>());
  const notifyRef = useRef(notify);
  const saveStateRef = useRef(onSaveState);
  useEffect(() => {
    notifyRef.current = notify;
    saveStateRef.current = onSaveState;
  });

  const applyLinks = useCallback(async (l: Link[]) => {
    setLinks(l);
    const ids = [...new Set(l.flatMap((x) => (x.to_note_id ? [x.to_note_id] : [])))];
    const notes = await Promise.all(ids.map((id) => getStore().getNote(id).catch(() => null)));
    setLinkTitles(Object.fromEntries(ids.map((id, i) => [id, notes[i]?.title || "Untitled"])));
  }, []);

  const reload = useCallback(async () => {
    const store = getKnowledgeStore();
    const [b, bt, t, l] = await Promise.all([
      store.listBlocks(noteId),
      store.listBlockTags(noteId),
      store.listTags(),
      store.listLinks(noteId),
    ]);
    // Keep text the user is typing right now: the debounced write has not landed yet.
    const merged = b.map((x) => {
      const p = pendingText.current.get(x.id);
      if (!p) savedText.current.set(x.id, x.text);
      else if (!savedText.current.has(x.id)) savedText.current.set(x.id, x.text);
      return p ? { ...x, text: p.text } : x;
    });
    blocksRef.current = merged;
    setBlocks(merged);
    setBlockTagsState(bt);
    setTags(t);
    await applyLinks(l);
    // Phase 3: verse references, prayer categories and the Bible translation.
    const pstore = getPrayerStore();
    const [vr, cats, tr] = await Promise.all([
      pstore.listVerseRefs(noteId).catch((): VerseRef[] => []),
      pstore.listPrayerCategories().catch((): string[] => []),
      pstore.getBibleTranslation().catch((): BibleTranslation => "NKJV"),
    ]);
    const byBlock: Record<string, VerseRef[]> = {};
    for (const r of vr) (byBlock[r.block_id] ??= []).push(r);
    setVerseRefs(byBlock);
    setCategories(cats);
    setTranslation(tr);
  }, [noteId, applyLinks]);

  useEffect(() => {
    if (!enabled) return;
    reload().catch((err) => console.error("load blocks failed", err));
  }, [enabled, reload]);

  /** Run actions one after another so quick taps do not race on the same block. */
  const run = useCallback(
    (fn: () => Promise<void>, failure: string) => {
      const next = queueRef.current.then(async () => {
        try {
          await fn();
        } catch (err) {
          console.error(err);
          notifyRef.current(err instanceof Error && err.message ? err.message : failure);
          await reload().catch(() => {});
        }
      });
      queueRef.current = next;
      return next;
    },
    [reload],
  );

  const syncVerseRefs = useCallback(
    async (list: { id: string; text: string }[]) => {
      try {
        const store = getPrayerStore();
        const existing = await store.listVerseRefs(noteId);
        let changed = false;
        for (const b of list) {
          const found = uniqueRefs(findVerseRefs(b.text));
          const have = existing.filter((r) => r.block_id === b.id);
          if (sameRefs(found, have)) continue;
          await store.setBlockVerseRefs(b.id, found);
          changed = true;
        }
        if (changed) {
          const fresh = await store.listVerseRefs(noteId);
          const byBlock: Record<string, VerseRef[]> = {};
          for (const r of fresh) (byBlock[r.block_id] ??= []).push(r);
          setVerseRefs(byBlock);
        }
      } catch (err) {
        console.error("verse refs failed", err);
      }
    },
    [noteId],
  );

  /** Returns false when the text could not be saved (the caller keeps it queued). */
  const writeText = useCallback(
    async (blockId: string, text: string): Promise<boolean> => {
      let retried = false;
      try {
        await withRetry(() => getKnowledgeStore().updateBlock(blockId, { text }), {
          onRetry: () => {
            retried = true;
            saveStateRef.current?.("retrying");
          },
        });
      } catch (err) {
        console.error(err);
        saveStateRef.current?.("error");
        notifyRef.current("Could not save your edit. It will be tried again");
        return false;
      }
      if (retried) saveStateRef.current?.("recovered");
      // Stored: the synchronous copy is no longer needed (unless the user typed more meanwhile).
      clearDraft("block", blockId, text);
      await syncVerseRefs([{ id: blockId, text }]);
      // [[wikilinks]] in the text drive the links table.
      const prev = savedText.current.get(blockId) ?? "";
      savedText.current.set(blockId, text);
      try {
        const store = getKnowledgeStore();
        if (await syncBlockLinks(store as LinkStore, { id: blockId, note_id: noteId }, prev, text)) {
          await applyLinks(await store.listLinks(noteId));
        }
      } catch (err) {
        console.error("link sync failed", err);
      }
      return true;
    },
    [syncVerseRefs, noteId, applyLinks],
  );

  /** Save one pending text; when that fails keep it queued and try again later (and on blur / leaving). */
  const persistRef = useRef<(blockId: string, text: string) => Promise<void>>(async () => {});
  const persistText = useCallback(
    async (blockId: string, text: string) => {
      const ok = await writeText(blockId, text);
      if (ok) return;
      if (pendingText.current.has(blockId)) return; // newer text is already waiting
      const timer = setTimeout(() => {
        const p = pendingText.current.get(blockId);
        if (!p) return;
        pendingText.current.delete(blockId);
        void persistRef.current(blockId, p.text);
      }, RETRY_LATER);
      pendingText.current.set(blockId, { text, timer });
    },
    [writeText],
  );
  useEffect(() => {
    persistRef.current = persistText;
  });

  const setText = useCallback(
    (blockId: string, text: string) => {
      blocksRef.current = blocksRef.current.map((b) => (b.id === blockId ? { ...b, text } : b));
      setBlocks(blocksRef.current);
      // Synchronous copy first: a reload inside the debounce window cannot lose the edit.
      stashDraft("block", blockId, text);
      const prev = pendingText.current.get(blockId);
      if (prev) clearTimeout(prev.timer);
      const timer = setTimeout(() => {
        pendingText.current.delete(blockId);
        void persistText(blockId, text);
      }, TEXT_DELAY);
      pendingText.current.set(blockId, { text, timer });
    },
    [persistText],
  );

  const flushText = useCallback(async () => {
    const entries = [...pendingText.current.entries()];
    pendingText.current.clear();
    await Promise.all(
      entries.map(([id, p]) => {
        clearTimeout(p.timer);
        return persistText(id, p.text);
      }),
    );
  }, [persistText]);

  // Do not lose an edit when leaving the note or hiding the tab.
  useEffect(() => {
    const onHide = (e?: Event) => {
      if (e?.type === "visibilitychange" && document.visibilityState !== "hidden") return;
      void flushText();
    };
    // Leaving a paragraph saves it at once.
    const onBlur = (e: FocusEvent) => {
      if (e.target instanceof HTMLTextAreaElement) void flushText();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    window.addEventListener("beforeunload", onHide);
    document.addEventListener("focusout", onBlur);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("beforeunload", onHide);
      document.removeEventListener("focusout", onBlur);
      void flushText();
    };
  }, [flushText]);

  const blockById = (id: string) => blocksRef.current.find((b) => b.id === id);

  const acceptSuggestion = useCallback(
    (blockId: string, name: string) =>
      run(async () => {
        const store = getKnowledgeStore();
        const clean = normalizeTagName(name);
        if (!clean) return;
        const tag = await store.createTag(clean);
        const current = (await store.listBlockTags(noteId))[blockId] ?? [];
        await store.setBlockTags(blockId, current.includes(tag.id) ? current : [...current, tag.id]);
        const rest = (blockById(blockId)?.suggested_tags ?? []).filter((n) => normalizeTagName(n) !== clean);
        await store.updateBlock(blockId, { suggested_tags: rest });
        await reload();
      }, "Could not add the tag"),
    [run, reload, noteId],
  );

  const dismissSuggestion = useCallback(
    (blockId: string, name: string) =>
      run(async () => {
        const rest = (blockById(blockId)?.suggested_tags ?? []).filter((n) => n !== name);
        await getKnowledgeStore().updateBlock(blockId, { suggested_tags: rest });
        await reload();
      }, "Could not dismiss the suggestion"),
    [run, reload],
  );

  const trackPrayer = useCallback(
    (blockId: string, category: string | null) =>
      run(async () => {
        const block = blockById(blockId);
        if (!block) return;
        await getPrayerStore().createPrayer({ text: block.text, block_id: blockId, category });
        await reload();
      }, "Could not track this prayer"),
    [run, reload],
  );

  const dismissPrayer = useCallback(
    (blockId: string) =>
      run(async () => {
        await getPrayerStore().dismissPrayerSuggestion(blockId);
        await reload();
      }, "Could not dismiss the suggestion"),
    [run, reload],
  );

  const removeTag = useCallback(
    (blockId: string, tagId: string) =>
      run(async () => {
        const store = getKnowledgeStore();
        const current = (await store.listBlockTags(noteId))[blockId] ?? [];
        await store.setBlockTags(
          blockId,
          current.filter((id) => id !== tagId),
        );
        await reload();
      }, "Could not remove the tag"),
    [run, reload, noteId],
  );

  const addTag = useCallback(
    (blockId: string, rawName: string) =>
      run(async () => {
        const clean = normalizeTagName(rawName);
        if (!clean) return;
        const store = getKnowledgeStore();
        const tag = await store.createTag(clean);
        const current = (await store.listBlockTags(noteId))[blockId] ?? [];
        if (!current.includes(tag.id)) await store.setBlockTags(blockId, [...current, tag.id]);
        // A manual tag that was also suggested is no longer a suggestion.
        const sugg = blockById(blockId)?.suggested_tags ?? [];
        const rest = sugg.filter((n) => normalizeTagName(n) !== clean);
        if (rest.length !== sugg.length) await store.updateBlock(blockId, { suggested_tags: rest });
        await reload();
      }, "Could not add the tag"),
    [run, reload, noteId],
  );

  /** The block with any text still waiting to be saved, so link actions work on what the user sees. */
  const freshBlock = async (blockId: string): Promise<Block | undefined> => {
    await flushText();
    return (await getKnowledgeStore().getBlocks([blockId]))[0];
  };

  const linkNote = useCallback(
    (blockId: string, note: Note) =>
      run(async () => {
        const block = await freshBlock(blockId);
        if (!block) return;
        const text = await linkBlockToNote(getKnowledgeStore() as LinkStore, block, note);
        savedText.current.set(blockId, text);
        await reload();
      }, "Could not add the link"),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- freshBlock only uses stable callbacks
    [run, reload, flushText],
  );

  const removeLink = useCallback(
    (linkId: string) =>
      run(async () => {
        const store = getKnowledgeStore();
        const link = links.find((l) => l.id === linkId);
        if (!link) return;
        const block = await freshBlock(link.from_block_id);
        const title = link.to_note_id ? (await getStore().getNote(link.to_note_id))?.title ?? null : null;
        if (block) {
          await unlinkBlockFromNote(store as LinkStore, block, link, title);
          savedText.current.delete(block.id);
        } else await store.deleteLink(linkId);
        await reload();
      }, "Could not remove the link"),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- freshBlock only uses stable callbacks
    [run, reload, flushText, links],
  );

  const acceptLinkSuggestion = useCallback(
    (blockId: string, title: string) =>
      run(async () => {
        const block = await freshBlock(blockId);
        if (!block) return;
        const r = await acceptLinkSuggestionFor(getKnowledgeStore() as LinkStore, block, title);
        savedText.current.set(blockId, r.text);
        await reload();
      }, "Could not add the link"),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- freshBlock only uses stable callbacks
    [run, reload, flushText],
  );

  const dismissLinkSuggestion = useCallback(
    (blockId: string, title: string) =>
      run(async () => {
        const block = await freshBlock(blockId);
        if (!block) return;
        await dismissLinkSuggestionFor(getKnowledgeStore() as LinkStore, block, title);
        await reload();
      }, "Could not dismiss the suggestion"),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- freshBlock only uses stable callbacks
    [run, reload, flushText],
  );

  // The text view and block sheet ask for link suggestions to be accepted or dismissed through the bus.
  useEffect(() => {
    if (!enabled) return;
    return linkBus.on((a) => {
      if (a.type === "accept") void acceptLinkSuggestion(a.blockId, a.title);
      else void dismissLinkSuggestion(a.blockId, a.title);
    });
  }, [enabled, acceptLinkSuggestion, dismissLinkSuggestion]);

  return {
    verseRefs,
    translation,
    categories,
    syncVerseRefs,
    trackPrayer,
    dismissPrayer,
    blocks,
    blockTags,
    tags,
    links,
    linkTitles,
    reload,
    setText,
    flushText,
    acceptSuggestion,
    dismissSuggestion,
    removeTag,
    addTag,
    linkNote,
    removeLink,
    acceptLinkSuggestion,
    dismissLinkSuggestion,
  };
}
