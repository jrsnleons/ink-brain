"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Toolbar, colorFor, sizeFor } from "@/components/canvas/Toolbar";
import { useToolbarLayout } from "@/components/canvas/toolbarLayout";
import type { CanvasTool } from "@/components/canvas/InkCanvas";
import { ConvertIcon, FocusIcon, MoreIcon } from "@/components/note/noteIcons";
import { useFocusMode } from "@/components/shell/FocusMode";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Toast, type ToastState } from "@/components/ui/Toast";
import { useTapUndo } from "@/components/canvas/GesturePill";
import { AiError } from "@/lib/ai/client";
import { renderPageForAI } from "@/lib/ai/render";
import type { ReadBlock } from "@/lib/ai/types";
import { useAuth } from "@/lib/auth";
import { matchBlocks } from "@/lib/blocks";
import { findVerseRefs } from "@/lib/bible/parse";
import { clearDraft, stashDraft } from "@/lib/data/draftJournal";
import { replayStashedDrafts } from "@/lib/data/replay";
import { withRetry } from "@/lib/data/retry";
import { sameRefs, uniqueRefs } from "@/lib/journal";
import { syncBlockLinks, type LinkStore } from "@/lib/links/service";
import { saveLabel } from "@/components/ui/SaveStatus";
import {
  getDevotionalStore,
  getKnowledgeStore,
  getPrayerStore,
  getStore,
  type ApplicationItem,
  type Block,
  type Devotional,
  type Note,
  type NotesStore,
} from "@/lib/data";
import {
  actionProgress,
  addAction,
  dropBlankActions,
  editAction,
  grownBy,
  growthFor,
  longDate,
  pageHeightFor,
  progressLabel,
  questionProgress,
  readWindows,
  removeAction,
  toggleAction,
} from "@/lib/devo/writing";
import { DEFAULT_PEN_STEP, PEN_SIZES } from "@/lib/ink/render";
import { canRedo, canUndo, createHistory, pushHistory, redoHistory, undoHistory, type History } from "@/lib/ink/history";
import { PAGE_WIDTH, type Stroke } from "@/lib/ink/types";
import { SLICE_SIZE, mergeSliceBlocks, sliceStrokes, strokesMaxY } from "@/lib/journalLong";
import { type PaperId, type PatternId } from "@/lib/paper";
import { getSupabase } from "@/lib/supabase/client";
import { getReader } from "@/lib/reader";
import { ApplicationList, AsText, PassageBlock, PrayAlong, ReadingBlock, Rule, SectionHeading, SmallButton, WritingArea, toneOf } from "./parts";

const SAVE_DELAY = 800;
const APP_DELAY = 500;
const TEXT_DELAY = 600;
/** After a text save gave up, it is tried again this much later (and at once on blur, hide or leaving). */
const TEXT_RETRY_LATER = 15000;
const PEN_SIZE_KEY = "inkbrain:pen-size";
const PAD = "px-5 min-[640px]:px-8";

type Pages = Stroke[][];
type SaveState = "saved" | "saving" | "retrying" | "error";

const wordKey = (id: string) => `inkbrain:devo:word:${id}`;
const trackedKey = (id: string) => `inkbrain:devo:prayer-tracked:${id}`;

function lsGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function lsSet(key: string, v: string): void {
  try {
    window.localStorage.setItem(key, v);
  } catch {
    /* not remembered */
  }
}

/** The devotional "booklet": passage, reading, questions with writing areas, reflect, application, prayer. */
export function DevotionalEditor({ noteId }: { noteId: string }) {
  const router = useRouter();
  const { status: authStatus } = useAuth();
  const { focus, setFocus } = useFocusMode();
  const [note, setNote] = useState<Note | null>(null);
  const [devo, setDevo] = useState<Devotional | null>(null);
  const [hist, setHist] = useState<History<Pages> | null>(null);
  const [heights, setHeights] = useState<number[]>([]);
  const [pageIds, setPageIds] = useState<Array<string | undefined>>([]);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [app, setApp] = useState<ApplicationItem[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [saveState, setSaveState] = useState<SaveState>("saved");

  const [tool, setTool] = useState<CanvasTool>("pen");
  const [colorSlot, setColorSlot] = useState(0);
  const [sizeStep, setSizeStepState] = useState(DEFAULT_PEN_STEP);
  const [penOnly, setPenOnly] = useState(true);
  const { insets } = useToolbarLayout();

  const [wordOpen, setWordOpen] = useState(true);
  const [prayAlongOpen, setPrayAlongOpen] = useState(false);
  const [textOpen, setTextOpen] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<ToastState | null>(null);
  const [readingKey, setReadingKey] = useState<string | null>(null);
  const [confirmRead, setConfirmRead] = useState<{ index: number; track: boolean } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tracked, setTracked] = useState(false);

  const storeRef = useRef<NotesStore | null>(null);
  const noteRef = useRef<Note | null>(null);
  const devoRef = useRef<Devotional | null>(null);
  const pagesRef = useRef<Pages>([]);
  const heightsRef = useRef<number[]>([]);
  const savedRef = useRef<Array<Stroke[] | undefined>>([]);
  const savedHeightRef = useRef<number[]>([]);
  const pageIdsRef = useRef<Array<string | undefined>>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const appRef = useRef<ApplicationItem[]>([]);
  const appDirtyRef = useRef(false);
  const appTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingTextRef = useRef(new Map<string, string>());
  /** Text of each "As text" paragraph as last stored and link-synced (what the next edit is diffed against). */
  const savedTextRef = useRef(new Map<string, string>());
  const textTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readingRef = useRef(false);
  const toastId = useRef(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const noteIdRef = useRef(noteId);

  useEffect(() => {
    noteRef.current = note;
  }, [note]);
  useEffect(() => {
    pagesRef.current = hist?.present ?? [];
  }, [hist]);

  const showToast = useCallback((kind: ToastState["kind"], text: string, action?: ToastState["action"]) => {
    toastId.current += 1;
    setToast({ id: toastId.current, kind, text, action });
  }, []);
  const closeToast = useCallback(() => setToast(null), []);

  // Load.
  useEffect(() => {
    if (authStatus === "loading") return;
    let cancelled = false;
    noteIdRef.current = noteId;
    (async () => {
      try {
        const store = getStore();
        storeRef.current = store;
        // Edits that were typed but not saved when the page went away last time.
        await replayStashedDrafts().catch(() => 0);
        if (cancelled) return;
        const n = await store.getNote(noteId);
        const d = n ? await getDevotionalStore().getDevotionalByNote(noteId) : null;
        if (cancelled) return;
        if (!n || !d) {
          setLoadState("missing");
          return;
        }
        const [pages, bl] = await Promise.all([store.listPages(noteId), getKnowledgeStore().listBlocks(noteId).catch((): Block[] => [])]);
        if (cancelled) return;
        const strokes: Pages = d.sections.map((s) => pages.find((p) => p.index === s.page_index)?.strokes ?? []);
        const ids = d.sections.map((s) => pages.find((p) => p.index === s.page_index)?.id);
        const hs = d.sections.map((s) => pageHeightFor(s.kind, pages.find((p) => p.index === s.page_index)?.height));
        heightsRef.current = hs;
        savedHeightRef.current = hs.slice();
        pageIdsRef.current = ids;
        savedRef.current = strokes.slice();
        pagesRef.current = strokes;
        appRef.current = d.application;
        devoRef.current = d;
        noteRef.current = n;
        try {
          const step = Number(window.localStorage.getItem(PEN_SIZE_KEY));
          if (Number.isInteger(step) && step >= 0 && step < PEN_SIZES.length) setSizeStepState(step);
        } catch {
          /* default size */
        }
        const w = lsGet(wordKey(noteId));
        setWordOpen(w === null ? true : w === "1");
        if (w === null) lsSet(wordKey(noteId), "1");
        setTracked(lsGet(trackedKey(noteId)) === "1");
        setHeights(hs);
        setPageIds(ids);
        savedTextRef.current = new Map(bl.map((b) => [b.id, b.text]));
        setBlocks(bl);
        setApp(d.application);
        setNote(n);
        setDevo(d);
        setHist(createHistory(strokes));
        setLoadState("ready");
      } catch (err) {
        console.error(err);
        if (!cancelled) setLoadState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [noteId, authStatus]);

  // -------------------------------------------------------------------------
  // Saving
  // -------------------------------------------------------------------------
  const doFlush = useCallback(async () => {
    const store = storeRef.current;
    const d = devoRef.current;
    if (!store || !d) return;
    const id = noteIdRef.current;
    const attempt = async () => {
      const pages = pagesRef.current;
      for (let i = 0; i < d.sections.length; i++) {
        const strokes = pages[i] ?? [];
        const height = heightsRef.current[i];
        if (savedRef.current[i] === strokes && savedHeightRef.current[i] === height) continue;
        const saved = await store.savePage({
          id: pageIdsRef.current[i],
          note_id: id,
          index: d.sections[i].page_index,
          strokes,
          width: PAGE_WIDTH,
          height,
        });
        const isNew = pageIdsRef.current[i] !== saved.id;
        pageIdsRef.current[i] = saved.id;
        savedRef.current[i] = strokes;
        savedHeightRef.current[i] = height;
        if (isNew) setPageIds(pageIdsRef.current.slice());
      }
    };
    try {
      await withRetry(attempt, { onRetry: () => setSaveState("retrying") });
      const clean = d.sections.every((_, i) => savedRef.current[i] === (pagesRef.current[i] ?? []) && savedHeightRef.current[i] === heightsRef.current[i]);
      setSaveState(clean && !timerRef.current ? "saved" : "saving");
    } catch (err) {
      console.error("save failed", err);
      setSaveState("error");
    }
  }, []);

  const flush = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    chainRef.current = chainRef.current.then(doFlush);
    return chainRef.current;
  }, [doFlush]);

  const scheduleSave = useCallback(() => {
    setSaveState("saving");
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void flush();
    }, SAVE_DELAY);
  }, [flush]);

  const flushApp = useCallback(async () => {
    if (appTimerRef.current) {
      clearTimeout(appTimerRef.current);
      appTimerRef.current = null;
    }
    const d = devoRef.current;
    if (!appDirtyRef.current || !d) return;
    appDirtyRef.current = false;
    const items = appRef.current;
    try {
      await withRetry(() => getDevotionalStore().updateApplication(d.id, dropBlankActions(items)), {
        onRetry: () => setSaveState("retrying"),
      });
      if (appRef.current === items) clearDraft("app", d.id);
      setSaveState((s) => (s === "error" ? s : timerRef.current ? s : "saved"));
    } catch (err) {
      console.error("application save failed", err);
      appDirtyRef.current = true;
      setSaveState("error");
    }
  }, []);

  /**
   * Write the edited "As text" paragraphs, then keep their [[links]] and verse references in step (same as the
   * Text view of a note). A paragraph that cannot be saved stays queued, the status says so, and it is tried again.
   */
  const flushTextRef = useRef<() => Promise<void>>(async () => {});
  const flushText = useCallback(async () => {
    if (textTimerRef.current) {
      clearTimeout(textTimerRef.current);
      textTimerRef.current = null;
    }
    const pending = Array.from(pendingTextRef.current.entries());
    pendingTextRef.current.clear();
    const k = getKnowledgeStore();
    let failed = false;
    for (const [id, text] of pending) {
      try {
        await withRetry(() => k.updateBlock(id, { text }), { onRetry: () => setSaveState("retrying") });
      } catch (err) {
        console.error("text save failed", err);
        failed = true;
        // keep it queued unless the user already typed something newer
        if (!pendingTextRef.current.has(id)) pendingTextRef.current.set(id, text);
        continue;
      }
      clearDraft("block", id, text);
      const prev = savedTextRef.current.get(id) ?? "";
      savedTextRef.current.set(id, text);
      try {
        await syncBlockLinks(k as LinkStore, { id, note_id: noteIdRef.current }, prev, text);
        const pstore = getPrayerStore();
        const found = uniqueRefs(findVerseRefs(text));
        const have = (await pstore.listVerseRefs(noteIdRef.current)).filter((r) => r.block_id === id);
        if (!sameRefs(found, have)) await pstore.setBlockVerseRefs(id, found);
      } catch (err) {
        console.error("link or verse sync failed", err);
      }
    }
    if (failed) {
      setSaveState("error");
      showToast("error", "Could not save your edit. It will be tried again");
      if (!textTimerRef.current) {
        textTimerRef.current = setTimeout(() => {
          textTimerRef.current = null;
          void flushTextRef.current();
        }, TEXT_RETRY_LATER);
      }
    } else if (pending.length > 0) {
      setSaveState((s) => (s === "retrying" || s === "error" ? (timerRef.current ? "saving" : "saved") : s));
    }
  }, [showToast]);

  useEffect(() => {
    flushTextRef.current = flushText;
  });

  const flushAll = useCallback(() => {
    void flush();
    void flushApp();
    void flushText();
  }, [flush, flushApp, flushText]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flushAll();
    };
    const onPageHide = () => flushAll();
    // Leaving a text field saves it at once.
    const onBlur = (e: FocusEvent) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) {
        void flushText();
        void flushApp();
      }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onPageHide);
    document.addEventListener("focusout", onBlur);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onPageHide);
      document.removeEventListener("focusout", onBlur);
      flushAll();
    };
  }, [flushAll, flushText, flushApp]);

  useEffect(() => () => setFocus(false), [setFocus]);

  // Close the overflow menu on outside press or Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const down = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [menuOpen]);

  // -------------------------------------------------------------------------
  // Writing
  // -------------------------------------------------------------------------
  const commit = useCallback(
    (index: number, strokes: Stroke[]) => {
      const d = devoRef.current;
      if (!d) return;
      const cur = pagesRef.current;
      const last = strokes[strokes.length - 1];
      const added = strokes.length > (cur[index]?.length ?? 0);
      if (added && last) {
        const h0 = heightsRef.current[index];
        const grown = grownBy(h0, strokesMaxY([last]), growthFor(d.sections[index].kind));
        if (grown !== h0) {
          heightsRef.current = heightsRef.current.map((h, i) => (i === index ? grown : h));
          setHeights(heightsRef.current);
        }
      }
      const next = cur.map((p, i) => (i === index ? strokes : p));
      pagesRef.current = next;
      setHist((h) => (h ? pushHistory(h, next) : h));
      scheduleSave();
    },
    [scheduleSave],
  );

  const undo = useCallback(() => {
    setHist((h) => (h ? undoHistory(h) : h));
    scheduleSave();
  }, [scheduleSave]);
  const redo = useCallback(() => {
    setHist((h) => (h ? redoHistory(h) : h));
    scheduleSave();
  }, [scheduleSave]);

  const tapUndo = useTapUndo({
    canUndo: !!hist && canUndo(hist),
    canRedo: !!hist && canRedo(hist),
    undo,
    redo,
  });

  const setSizeStep = useCallback((i: number) => {
    setSizeStepState(i);
    lsSet(PEN_SIZE_KEY, String(i));
  }, []);

  const patchNote = useCallback((patch: { paper?: PaperId; pattern?: PatternId }) => {
    setNote((n) => (n ? { ...n, ...patch } : n));
    setSaveState("saving");
    storeRef.current
      ?.updateNote(noteIdRef.current, patch)
      .then(() => setSaveState((s) => (s === "saving" && !timerRef.current ? "saved" : s)))
      .catch((err) => {
        console.error(err);
        setSaveState("error");
      });
  }, []);

  // -------------------------------------------------------------------------
  // Application checklist
  // -------------------------------------------------------------------------
  const changeApp = useCallback((next: ApplicationItem[]) => {
    appRef.current = next;
    appDirtyRef.current = true;
    // Synchronous copy first: a reload inside the debounce window cannot lose the edit.
    if (devoRef.current) stashDraft("app", devoRef.current.id, next);
    setApp(next);
    setSaveState("saving");
    if (appTimerRef.current) clearTimeout(appTimerRef.current);
    appTimerRef.current = setTimeout(() => {
      appTimerRef.current = null;
      void flushApp();
    }, APP_DELAY);
  }, [flushApp]);

  // -------------------------------------------------------------------------
  // Recognised text
  // -------------------------------------------------------------------------
  const blocksFor = useCallback(
    (index: number): Block[] => {
      const id = pageIds[index];
      return id ? blocks.filter((b) => b.page_id === id).sort((a, b) => a.order - b.order) : [];
    },
    [blocks, pageIds],
  );

  const setBlockText = useCallback(
    (id: string, text: string) => {
      setBlocks((list) => list.map((b) => (b.id === id ? { ...b, text } : b)));
      pendingTextRef.current.set(id, text);
      stashDraft("block", id, text);
      if (textTimerRef.current) clearTimeout(textTimerRef.current);
      textTimerRef.current = setTimeout(() => {
        textTimerRef.current = null;
        void flushText();
      }, TEXT_DELAY);
    },
    [flushText],
  );

  /** Reads one section's ink and replaces that page's blocks. Returns the section's text, or null when nothing was read. */
  const convertSection = useCallback(
    async (index: number, opts: { confirmed?: boolean; track?: boolean } = {}): Promise<string | null> => {
      const n = noteRef.current;
      const d = devoRef.current;
      if (!n || !d || readingRef.current) return null;
      const section = d.sections[index];
      const k = getKnowledgeStore();

      // Devotional answers are personal: ask first, like a journal page.
      if (!opts.confirmed) {
        const settings = await k.getSettings();
        if (settings.ask_before_ai_journal) {
          setConfirmRead({ index, track: !!opts.track });
          return null;
        }
      }

      readingRef.current = true;
      setReadingKey(section.key);
      showToast("progress", "Reading…");
      try {
        await flush();
        const strokes = pagesRef.current[index] ?? [];
        const windows = readWindows(strokes);
        if (windows.length === 0) {
          showToast("info", "Nothing written here yet");
          return null;
        }
        const pageId = pageIdsRef.current[index];
        if (!pageId) throw new Error("Could not save the page before reading it");
        const existingTags = (await k.listTags()).map((t) => t.name);
        const reader = getReader();
        const results: Array<{ slice: (typeof windows)[number]; blocks: ReadBlock[] }> = [];
        for (let w = 0; w < windows.length; w++) {
          if (windows.length > 1) showToast("progress", `Reading part ${w + 1} of ${windows.length}…`);
          const img = await renderPageForAI(sliceStrokes(strokes, windows[w]), SLICE_SIZE.width, SLICE_SIZE.height);
          // The reader route knows the journal prompt; devotional answers are read the same way.
          const r = await reader({ image: img.image, width: img.width, height: img.height, quality: "fast", noteType: "journal", existingTags });
          results.push({ slice: windows[w], blocks: r.blocks });
        }
        const read = windows.length === 1 ? results[0].blocks : mergeSliceBlocks(results);
        if (read.length === 0) {
          showToast("info", "No handwriting found here");
          return null;
        }
        const old = (await k.listBlocks(noteIdRef.current)).filter((b) => b.page_id === pageId);
        await k.replacePageBlocks(noteIdRef.current, pageId, matchBlocks(old, read));
        const fresh = await k.listBlocks(noteIdRef.current);
        setBlocks(fresh);
        setTextOpen((o) => ({ ...o, [section.key]: true }));
        showToast("info", `Converted to text · ${read.length} ${read.length === 1 ? "paragraph" : "paragraphs"}`);
        return fresh
          .filter((b) => b.page_id === pageId)
          .sort((a, b) => a.order - b.order)
          .map((b) => b.text.trim())
          .filter(Boolean)
          .join("\n\n");
      } catch (err) {
        if (err instanceof AiError) {
          if (err.code === "unauthorized") showToast("error", err.message, (getSupabase() ? { href: "/sign-in/", label: "Sign in" } : undefined));
          else showToast("error", err.message);
        } else {
          console.error(err);
          showToast("error", err instanceof Error && err.message.startsWith("Could not save") ? err.message : "Reading failed. Try again");
        }
        return null;
      } finally {
        readingRef.current = false;
        setReadingKey(null);
      }
    },
    [flush, showToast],
  );

  /** Track the prayer section as a prayer request. Only runs when the person taps the button. */
  const trackPrayer = useCallback(
    async (index: number, opts: { confirmed?: boolean } = {}) => {
      const d = devoRef.current;
      if (!d) return;
      await flushText();
      const pageId = pageIdsRef.current[index];
      let text = pageId
        ? (await getKnowledgeStore().listBlocks(noteIdRef.current))
            .filter((b) => b.page_id === pageId)
            .sort((a, b) => a.order - b.order)
            .map((b) => b.text.trim())
            .filter(Boolean)
            .join("\n\n")
        : "";
      if (!text) {
        if ((pagesRef.current[index] ?? []).length === 0) {
          showToast("info", "Write your prayer first");
          return;
        }
        const read = await convertSection(index, { confirmed: opts.confirmed, track: true });
        if (!read) return; // either asked first (the dialog continues) or nothing was read
        text = read;
      }
      try {
        await getPrayerStore().createPrayer({ text, category: "Devotional" });
        lsSet(trackedKey(noteIdRef.current), "1");
        setTracked(true);
        showToast("info", "Added to your prayer requests", { href: "/prayers/", label: "Open Prayers" });
      } catch (err) {
        console.error(err);
        showToast("error", "Could not add the prayer request");
      }
    },
    [convertSection, flushText, showToast],
  );

  const sections = devo?.sections;
  const pages = hist?.present;
  const color = useMemo(() => (note ? colorFor(tool, note.paper, colorSlot) : undefined), [tool, note, colorSlot]);
  const size = sizeFor(tool, sizeStep);

  if (loadState === "loading") {
    return (
      <div className="flex h-full min-h-0 flex-1 items-center justify-center bg-black text-sm text-[#9A9A9A]" role="status">
        Loading…
      </div>
    );
  }
  if (loadState !== "ready" || !note || !devo || !hist || !sections || !pages) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-black text-[#EDEDED]">
        <p className="font-serif text-xl font-semibold">{loadState === "error" ? "Could not open this devotional" : "Devotional not found"}</p>
        <Link href="/devotional/" className="flex h-11 items-center rounded-xl border border-[#2A2A2A] px-4 text-sm font-medium hover:bg-[#141414]">
          Back to devotionals
        </Link>
      </div>
    );
  }

  const tone = toneOf(note.paper);
  const qp = questionProgress(sections, pages);
  const ap = actionProgress(app);
  const fullProgress = progressLabel(qp, ap);
  const shortProgress = [qp.total > 0 ? `${qp.answered}/${qp.total} answered` : "", ap.total > 0 ? `${ap.done}/${ap.total} done` : ""].filter(Boolean).join(" · ") || "Not started";
  const reading = readingKey !== null;

  const indexOfKind = (kind: "reflect" | "prayer") => sections.findIndex((s) => s.kind === kind);
  const reflectIdx = indexOfKind("reflect");
  const prayerIdx = indexOfKind("prayer");

  const writing = (i: number, placeholder: string) => (
    <WritingArea
      tone={tone}
      paper={note.paper}
      pattern={note.pattern}
      strokes={pages[i] ?? []}
      height={heights[i] ?? growthFor(sections[i].kind).start}
      onChange={(s) => commit(i, s)}
      tool={tool}
      color={color}
      size={size}
      penOnly={penOnly}
      onTapGesture={tapUndo.onTapGesture}
      testId={`ink-${sections[i].key}`}
      label={`${sections[i].label} writing area`}
      placeholder={placeholder}
      empty={(pages[i] ?? []).length === 0}
    />
  );

  const convertButton = (i: number) => (
    <SmallButton
      tone={tone}
      testId={`convert-${sections[i].key}`}
      disabled={reading || (pages[i] ?? []).length === 0}
      label={`Convert ${sections[i].label} to text`}
      onClick={() => void convertSection(i)}
    >
      <ConvertIcon size={17} />
      {readingKey === sections[i].key ? "Reading…" : "Convert to text"}
    </SmallButton>
  );

  const asText = (i: number) => (
    <AsText
      tone={tone}
      name={sections[i].key}
      blocks={blocksFor(i)}
      open={!!textOpen[sections[i].key]}
      onToggle={() => setTextOpen((o) => ({ ...o, [sections[i].key]: !o[sections[i].key] }))}
      onText={setBlockText}
    />
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-black text-[#EDEDED]">
      {!focus && (
        <header className="flex shrink-0 items-center gap-1.5 border-b border-[#1A1A1A] px-3 pb-2 pt-3 md:gap-3 md:px-5">
          <Link href="/devotional/" aria-label="Back to devotionals" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-[#141414]">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </Link>
          <div className="min-w-0 flex-1 truncate font-serif text-lg font-semibold">Devotional</div>
          <span
            data-testid="progress-chip-top"
            title={fullProgress}
            className="shrink-0 rounded-full border border-[#2A2A2A] px-3 py-1 text-[12px] font-medium text-[#C9C9C9]"
          >
            {shortProgress}
          </span>
          <span
            role="status"
            aria-live="polite"
            data-testid="save-status"
            className={`shrink-0 text-xs max-md:sr-only ${saveState === "error" ? "text-[#FF7B72]" : saveState === "retrying" ? "text-[#F2C46B]" : "text-[#9A9A9A]"}`}
          >
            {saveLabel(saveState)}
          </span>
          <button
            type="button"
            aria-label="Focus mode"
            title="Focus mode"
            onClick={() => setFocus(true)}
            className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#1F1F1F] text-[#EDEDED] hover:bg-[#141414]"
          >
            <FocusIcon size={16} />
          </button>
          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              aria-label="More actions"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
              className={`flex size-11 items-center justify-center rounded-full text-[#BDBDBD] hover:bg-[#141414] hover:text-white ${menuOpen ? "bg-[#1C1C1C]" : ""}`}
            >
              <MoreIcon size={20} />
            </button>
            {menuOpen && (
              <div
                role="menu"
                aria-label="More actions"
                className="absolute right-0 top-full z-30 mt-1 flex w-64 flex-col rounded-2xl border border-[#262626] bg-[#0A0A0A] p-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.8)]"
              >
                {devo.source_url && (
                  <a
                    role="menuitem"
                    href={devo.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-[#141414]"
                  >
                    Open original
                  </a>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setConfirmDelete(true);
                  }}
                  className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm text-[#FF7B72] hover:bg-[#141414]"
                >
                  Delete devotional
                </button>
              </div>
            )}
          </div>
        </header>
      )}

      <div className="relative min-h-0 flex-1">
        {focus && (
          <button
            type="button"
            onClick={() => setFocus(false)}
            aria-label="Exit focus mode"
            title="Exit focus mode"
            className="absolute right-3 top-3 z-20 flex h-11 items-center gap-2 rounded-xl border border-[#262626] bg-[#0A0A0A]/90 px-3.5 text-sm font-medium text-[#EDEDED] backdrop-blur hover:bg-[#141414]"
          >
            <FocusIcon size={16} />
            Exit focus
          </button>
        )}

        <div
          className="h-full overflow-y-auto overscroll-contain"
          data-testid="devo-scroller"
          // Leave room for the floating toolbar so it never covers a writing area.
          style={{ paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: insets.bottom }}
        >
          <article
            aria-label={devo.title}
            data-testid="devo-booklet"
            className="mx-auto my-3 flex w-[calc(100%-20px)] max-w-[760px] flex-col gap-10 overflow-hidden rounded-[22px] pb-28 pt-8 min-[640px]:w-[calc(100%-40px)]"
            style={{ background: tone.page, color: tone.ink }}
          >
            {/* Header */}
            <header className={`flex flex-col gap-3 ${PAD}`}>
              <div className="text-[13px]" style={{ color: tone.muted }}>
                {longDate(devo.devo_date)}
              </div>
              <h1 className="m-0 font-serif text-[38px] font-semibold leading-[1.1] tracking-[-0.01em] min-[640px]:text-[44px]" style={{ color: tone.ink }} data-testid="devo-title">
                {devo.title}
              </h1>
              <div className="flex flex-wrap items-center gap-2">
                {devo.passage_ref && (
                  <span className="rounded-full px-3 text-[14px] font-semibold leading-8" style={{ background: `${tone.accent}26`, color: tone.accent }}>
                    {devo.passage_ref}
                  </span>
                )}
                <span
                  data-testid="progress-chip"
                  className="rounded-full border px-3 text-[13px] font-medium leading-8"
                  style={{ borderColor: tone.rule, color: tone.muted }}
                >
                  {fullProgress}
                </span>
                {devo.source_url && (
                  <a
                    href={devo.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-11 items-center text-[14px] font-medium underline-offset-2 hover:underline"
                    style={{ color: tone.accent }}
                  >
                    From Living Word NRA ↗
                  </a>
                )}
              </div>
            </header>

            <div className={PAD}>
              <Rule tone={tone} />
            </div>

            <div className={PAD}>
              <PassageBlock devo={devo} paper={note.paper} />
            </div>

            {devo.reading.length > 0 && (
              <div className={PAD}>
                <ReadingBlock
                  devo={devo}
                  paper={note.paper}
                  open={wordOpen}
                  onToggle={() => {
                    const next = !wordOpen;
                    setWordOpen(next);
                    lsSet(wordKey(noteId), next ? "1" : "0");
                  }}
                />
              </div>
            )}

            {/* Questions */}
            {sections.some((s) => s.kind === "question") && (
              <section aria-labelledby="devo-questions" className="flex flex-col gap-8" data-testid="devo-questions">
                <div className={`flex flex-col gap-2 ${PAD}`}>
                  <SectionHeading tone={tone} id="devo-questions" eyebrow="Answer in your own hand">
                    Reflect &amp; Apply
                  </SectionHeading>
                </div>
                {sections.map((s, i) =>
                  s.kind !== "question" ? null : (
                    <div key={s.key} className="flex flex-col gap-3" data-testid={`question-${s.key}`}>
                      <div className={`flex items-start gap-3 ${PAD}`}>
                        <p className="m-0 min-w-0 flex-1 font-serif text-[19px] font-medium leading-[1.5]" style={{ color: tone.ink }}>
                          <span className="mr-2 font-semibold" style={{ color: tone.accent }}>
                            {s.key.slice(1)}.
                          </span>
                          {devo.questions[Number(s.key.slice(1)) - 1]}
                        </p>
                        {convertButton(i)}
                      </div>
                      {writing(i, "Write your answer")}
                      {asText(i)}
                    </div>
                  ),
                )}
              </section>
            )}

            {/* Reflect */}
            {reflectIdx >= 0 && (
              <section aria-labelledby="devo-reflect" className="flex flex-col gap-3" data-testid="devo-reflect">
                <div className={`flex flex-col gap-2 ${PAD}`}>
                  <SectionHeading tone={tone} id="devo-reflect" right={convertButton(reflectIdx)}>
                    Reflect
                  </SectionHeading>
                  <p className="m-0 font-serif text-[16px] italic" style={{ color: tone.muted }}>
                    Write freely — this space grows as you write.
                  </p>
                </div>
                {writing(reflectIdx, "Start writing…")}
                {asText(reflectIdx)}
              </section>
            )}

            {/* Application */}
            <section aria-labelledby="devo-application" className={`flex flex-col gap-3 ${PAD}`} data-testid="devo-application">
              <SectionHeading tone={tone} id="devo-application" eyebrow="Put it into practice">
                Application
              </SectionHeading>
              <ApplicationList
                tone={tone}
                items={app}
                onToggle={(id) => changeApp(toggleAction(appRef.current, id))}
                onEdit={(id, t) => changeApp(editAction(appRef.current, id, t))}
                onRemove={(id) => changeApp(removeAction(appRef.current, id))}
                onAdd={(t) => changeApp(addAction(appRef.current, t))}
              />
            </section>

            {/* Prayer */}
            {prayerIdx >= 0 && (
              <section aria-labelledby="devo-prayer" className="flex flex-col gap-4" data-testid="devo-prayer">
                <div className={`flex flex-col gap-4 ${PAD}`}>
                  <SectionHeading tone={tone} id="devo-prayer" right={convertButton(prayerIdx)}>
                    Prayer
                  </SectionHeading>
                  {devo.site_prayer && <PrayAlong tone={tone} text={devo.site_prayer} open={prayAlongOpen} onToggle={() => setPrayAlongOpen((o) => !o)} />}
                  <p className="m-0 font-serif text-[16px] italic" style={{ color: tone.muted }}>
                    Pray in your own words — this space grows as you write.
                  </p>
                </div>
                {writing(prayerIdx, "Write your prayer…")}
                {asText(prayerIdx)}
                <div className={`flex flex-col gap-2 ${PAD}`}>
                  <div className="flex flex-wrap items-center gap-3">
                    <SmallButton
                      tone={tone}
                      primary={!tracked}
                      testId="track-prayer"
                      disabled={reading || tracked}
                      onClick={() => void trackPrayer(prayerIdx)}
                    >
                      {tracked ? "Tracked as a prayer request" : "Track as prayer request"}
                    </SmallButton>
                    {tracked && (
                      <Link href="/prayers/" className="flex min-h-11 items-center text-[14px] font-semibold underline-offset-2 hover:underline" style={{ color: tone.accent }}>
                        Open Prayers
                      </Link>
                    )}
                  </div>
                  <p className="m-0 text-[13px]" style={{ color: tone.muted }}>
                    Adds this prayer to your Prayers list under “Devotional”. Nothing is added until you tap.
                  </p>
                </div>
              </section>
            )}
          </article>
        </div>

        <Toolbar
              floating
              tool={tool}
              onTool={setTool}
              paper={note.paper}
              onPaper={(paper) => patchNote({ paper })}
              pattern={note.pattern}
              onPattern={(pattern) => patchNote({ pattern })}
              colorSlot={colorSlot}
              onColorSlot={setColorSlot}
              sizeStep={sizeStep}
              onSizeStep={setSizeStep}
              penOnly={penOnly}
              onPenOnly={setPenOnly}
              canUndo={canUndo(hist)}
              canRedo={canRedo(hist)}
              onUndo={undo}
              onRedo={redo}
            />

        {tapUndo.pill}
        <Toast toast={toast} onClose={closeToast} />
      </div>

      {confirmRead && (
        <ConfirmDialog
          title="Send this writing to the AI to read?"
          body="Devotional answers are private, like journal pages."
          confirmLabel="Read"
          dontAskLabel="Don't ask again"
          onCancel={() => setConfirmRead(null)}
          onConfirm={(dontAsk) => {
            const req = confirmRead;
            setConfirmRead(null);
            if (dontAsk) {
              getKnowledgeStore()
                .updateSettings({ ask_before_ai_journal: false })
                .catch(() => showToast("error", "Could not save that setting"));
            }
            if (req.track) void trackPrayer(req.index, { confirmed: true });
            else void convertSection(req.index, { confirmed: true });
          }}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Delete this devotional?"
          body="Your writing, converted text and actions for this day are removed from this device. This cannot be undone."
          confirmLabel="Delete"
          destructive
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false);
            const store = storeRef.current;
            if (!store) return;
            // Nothing left to save: stop the timers so a late save does not bring the note back.
            if (timerRef.current) clearTimeout(timerRef.current);
            timerRef.current = null;
            if (appTimerRef.current) clearTimeout(appTimerRef.current);
            appTimerRef.current = null;
            appDirtyRef.current = false;
            pendingTextRef.current.clear();
            storeRef.current = null; // the editor's own saves stop here
            store
              .deleteNote(noteId)
              .then(() => router.push("/devotional/"))
              .catch((err) => {
                console.error(err);
                storeRef.current = store;
                showToast("error", "Could not delete this devotional");
              });
          }}
        />
      )}
    </div>
  );
}
