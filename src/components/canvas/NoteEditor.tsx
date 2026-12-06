"use client";

import { HwInput } from "@/components/handwriting/HandwritingField";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AiError } from "@/lib/ai/client";
import { renderPageForAI } from "@/lib/ai/render";
import type { ReadBlock, ReadQuality } from "@/lib/ai/types";
import { useAuth } from "@/lib/auth";
import { matchBlocks } from "@/lib/blocks";
import { getKnowledgeStore, getStore, type Block, type Note, type NotesStore } from "@/lib/data";
import { getReader } from "@/lib/reader";
import { useFocusMode } from "@/components/shell/FocusMode";
import { getDearGod, touchesPageBottom } from "@/lib/journal";
import {
  SLICE_SIZE,
  grownHeight,
  isLongJournal,
  mergeSliceBlocks,
  planSlices,
  sliceStrokes,
  strokeSpan,
  strokesMaxY,
  type Span,
} from "@/lib/journalLong";
import { AreasOverlay } from "@/components/note/AreasOverlay";
import { BlockSheet } from "@/components/note/BlockSheet";
import { ConvertIcon, FocusIcon, InkPenIcon, MoreIcon, RefreshIcon, SlidersIcon, TextLinesIcon } from "@/components/note/noteIcons";
import { TextView } from "@/components/note/TextView";
import { useKnowledge } from "@/components/note/useKnowledge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Toast, type ToastState } from "@/components/ui/Toast";
import { PAPERS, type PaperId, type PatternId } from "@/lib/paper";
import { PAGE_HEIGHT, PAGE_WIDTH, type Stroke, type Viewport } from "@/lib/ink/types";
import { parseViewport } from "@/lib/viewport/transform";
import { bboxToWorld, freeformPageSize, renderFreeformForAI, type AiRegion } from "@/lib/viewport/freeform";
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  replacePresent,
  undoHistory,
  type History,
} from "@/lib/ink/history";
import type { CanvasTool } from "./InkCanvas";
import { ViewportCanvas, type ViewApi } from "./ViewportCanvas";
import { ViewHud } from "./ViewHud";
import { Toolbar, colorFor, sizeFor } from "./Toolbar";
import { DEFAULT_PEN_STEP, PEN_SIZES } from "@/lib/ink/render";

const SAVE_DELAY = 800;
const AUTO_READ_DELAY = 4000;
const LONG_PRESS_MS = 600;

type View = "ink" | "text";

type Pages = Stroke[][];
type SaveState = "saved" | "saving" | "error";

/** After undo/redo, keep every page that exists now (pages added later are emptied, not dropped). */
function padPages(h: History<Pages>, count: number): History<Pages> {
  if (h.present.length >= count) return h;
  const extra = Array.from({ length: count - h.present.length }, (): Stroke[] => []);
  return replacePresent(h, [...h.present, ...extra]);
}

const PEN_SIZE_KEY = "inkbrain:pen-size";
const VIEW_KEY = (id: string) => `inkbrain:view:${id}`;
const LOCK_KEY = "inkbrain:view-lock";

function loadView(noteId: string): { viewport: Viewport | null; rotate: boolean } {
  try {
    const raw = window.localStorage.getItem(VIEW_KEY(noteId));
    if (!raw) return { viewport: null, rotate: false };
    const o = JSON.parse(raw) as Record<string, unknown>;
    return { viewport: parseViewport(o), rotate: o.rotate === true };
  } catch {
    return { viewport: null, rotate: false };
  }
}

function saveView(noteId: string, viewport: Viewport | null, rotate: boolean): void {
  try {
    window.localStorage.setItem(VIEW_KEY(noteId), JSON.stringify({ ...(viewport ?? {}), rotate }));
  } catch {
    /* private mode or blocked storage: the view just is not remembered */
  }
}

function loadLock(): boolean {
  try {
    return window.localStorage.getItem(LOCK_KEY) === "1";
  } catch {
    return false;
  }
}

export function NoteEditor({ noteId, initialView = "ink" }: { noteId: string; initialView?: View }) {
  const { status: authStatus } = useAuth();
  const [note, setNote] = useState<Note | null>(null);
  const [title, setTitle] = useState("");
  const [hist, setHist] = useState<History<Pages> | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [saveState, setSaveState] = useState<SaveState>("saved");

  const [tool, setTool] = useState<CanvasTool>("pen");
  const [colorSlot, setColorSlot] = useState(0);
  const [sizeStep, setSizeStepState] = useState(DEFAULT_PEN_STEP);
  const setSizeStep = useCallback((i: number) => {
    setSizeStepState(i);
    try {
      window.localStorage.setItem(PEN_SIZE_KEY, String(i));
    } catch {
      /* not remembered */
    }
  }, []);
  const [penOnly, setPenOnly] = useState(true);

  const [view, setViewState] = useState<View>(initialView);
  const [showAreas, setShowAreas] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [readingPage, setReadingPage] = useState<number | null>(null);
  const [confirmRead, setConfirmRead] = useState<{ index: number; quality: ReadQuality } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(0);
  const [pageIds, setPageIds] = useState<Array<string | undefined>>([]);
  // Height of each page in page units. A long journal entry is page 0 with a height that grows as you write.
  const [pageHeights, setPageHeights] = useState<number[]>([]);
  const pageHeightsRef = useRef<number[]>([]);
  const [dearGod, setDearGodOn] = useState(false);
  const { focus, setFocus } = useFocusMode();
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [locked, setLockedState] = useState(false);
  const [freeRotate, setFreeRotate] = useState(false);
  const viewportRef = useRef<Viewport | null>(null);
  const freeRotateRef = useRef(false);

  const storeRef = useRef<NotesStore | null>(null);
  const pagesRef = useRef<Pages>([]);
  const savedRef = useRef<Array<Stroke[] | undefined>>([]);
  const pageIdsRef = useRef<Array<string | undefined>>([]);
  const titleRef = useRef({ value: "", dirty: false });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const noteIdRef = useRef(noteId);
  const noteRef = useRef<Note | null>(null);
  const readingRef = useRef(false);
  const lastReadRef = useRef<Array<Stroke[] | undefined>>([]);
  const currentPageRef = useRef(0);
  const autoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastId = useRef(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const longPressRef = useRef<{ timer: ReturnType<typeof setTimeout> | null; fired: boolean }>({ timer: null, fired: false });

  useEffect(() => {
    pagesRef.current = hist?.present ?? [];
  }, [hist]);

  useEffect(() => {
    noteRef.current = note;
  }, [note]);

  const showToast = useCallback((kind: ToastState["kind"], text: string, action?: ToastState["action"]) => {
    toastId.current += 1;
    setToast({ id: toastId.current, kind, text, action });
  }, []);
  const closeToast = useCallback(() => setToast(null), []);
  const kn = useKnowledge(noteId, loadState === "ready", (m) => showToast("error", m));
  const knRef = useRef(kn);
  useEffect(() => {
    knRef.current = kn;
  });

  // Load.
  useEffect(() => {
    // Wait for auth so getStore() returns the right store (Supabase vs local).
    if (authStatus === "loading") return;
    let cancelled = false;
    noteIdRef.current = noteId;
    (async () => {
      try {
        const store = getStore();
        storeRef.current = store;
        const n = await store.getNote(noteId);
        if (cancelled) return;
        if (!n) {
          setLoadState("missing");
          return;
        }
        const pages = await store.listPages(noteId);
        if (cancelled) return;
        const count = Math.max(1, ...pages.map((p) => p.index + 1));
        const strokes: Pages = Array.from({ length: count }, (): Stroke[] => []);
        const ids: Array<string | undefined> = [];
        const heights: number[] = Array.from({ length: count }, () => PAGE_HEIGHT);
        for (const p of pages) {
          strokes[p.index] = p.strokes ?? [];
          ids[p.index] = p.id;
          if (n.type === "journal" && p.height > 0) heights[p.index] = p.height;
        }
        pageHeightsRef.current = heights;
        setPageHeights(heights);
        pageIdsRef.current = ids;
        setPageIds(ids.slice());
        savedRef.current = strokes.slice();
        pagesRef.current = strokes;
        titleRef.current = { value: n.title, dirty: false };
        const saved = loadView(noteId);
        viewportRef.current = saved.viewport;
        freeRotateRef.current = saved.rotate;
        setViewport(saved.viewport);
        setFreeRotate(saved.rotate);
        setLockedState(loadLock());
        try {
          const step = Number(window.localStorage.getItem(PEN_SIZE_KEY));
          if (Number.isInteger(step) && step >= 0 && step < PEN_SIZES.length) setSizeStepState(step);
        } catch {
          /* default size */
        }
        setDearGodOn(n.type === "journal" && getDearGod(noteId));
        setNote(n);
        setTitle(n.title);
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

  const doFlush = useCallback(async () => {
    const store = storeRef.current;
    if (!store) return;
    const id = noteIdRef.current;
    try {
      if (titleRef.current.dirty) {
        titleRef.current.dirty = false;
        await store.updateNote(id, { title: titleRef.current.value });
      }
      const pages = pagesRef.current;
      for (let i = 0; i < pages.length; i++) {
        const strokes = pages[i];
        if (savedRef.current[i] === strokes) continue;
        const saved = await store.savePage({
          id: pageIdsRef.current[i],
          note_id: id,
          index: i,
          strokes,
          ...(noteRef.current?.type === "freeform"
            ? freeformPageSize(strokes)
            : { width: PAGE_WIDTH, height: pageHeightsRef.current[i] ?? PAGE_HEIGHT }),
        });
        const isNew = pageIdsRef.current[i] !== saved.id;
        pageIdsRef.current[i] = saved.id;
        savedRef.current[i] = strokes;
        if (isNew) setPageIds(pageIdsRef.current.slice());
      }
      const clean = pagesRef.current.every((s, i) => savedRef.current[i] === s) && !titleRef.current.dirty;
      setSaveState(clean ? "saved" : "saving");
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

  // Save when the tab/app goes away.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    const onPageHide = () => void flush();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      void flush();
    };
  }, [flush]);

  // -------------------------------------------------------------------------
  // Handwriting to text
  // -------------------------------------------------------------------------
  const readPageAt = useCallback(
    async (index: number, opts: { quality?: ReadQuality; auto?: boolean; confirmed?: boolean } = {}) => {
      const quality = opts.quality ?? "fast";
      const n = noteRef.current;
      if (!n || readingRef.current) return;
      const kstore = getKnowledgeStore();

      if (n.type === "journal" && !opts.confirmed) {
        const settings = await kstore.getSettings();
        if (settings.ask_before_ai_journal) {
          if (!opts.auto) setConfirmRead({ index, quality });
          return;
        }
      }

      readingRef.current = true;
      setReadingPage(index);
      showToast("progress", "Reading…");
      try {
        await flush();
        const strokes = pagesRef.current[index] ?? [];
        if (strokes.length === 0) {
          showToast("info", "Nothing written on this page yet");
          return;
        }
        const pageId = pageIdsRef.current[index];
        if (!pageId) throw new Error("Could not save the page before reading it");

        // A freeform canvas has no page edge: send the written region, scaled to the AI limits.
        // A long journal page is read in 1000 x 1414 slices from the top down, one call each.
        const existingTags = (await kstore.listTags()).map((t) => t.name);
        const reader = getReader();
        const long = isLongJournal(n.type, pagesRef.current.length);
        let region: AiRegion | null = null;
        let read: ReadBlock[];
        if (long) {
          const spans = strokes.filter((s) => s.tool !== "highlighter").map(strokeSpan).filter((x): x is Span => x !== null);
          const slices = planSlices(spans);
          const results: Array<{ slice: (typeof slices)[number]; blocks: ReadBlock[] }> = [];
          for (let k = 0; k < slices.length; k++) {
            if (slices.length > 1) showToast("progress", `Reading part ${k + 1} of ${slices.length}…`);
            const img = await renderPageForAI(sliceStrokes(strokes, slices[k]), SLICE_SIZE.width, SLICE_SIZE.height);
            const r = await reader({ image: img.image, width: img.width, height: img.height, quality, noteType: n.type, existingTags });
            results.push({ slice: slices[k], blocks: r.blocks });
          }
          read = mergeSliceBlocks(results);
        } else {
          let rendered: { image: string; width: number; height: number };
          if (n.type === "freeform") {
            const r = await renderFreeformForAI(strokes);
            region = r.region;
            rendered = r;
          } else {
            rendered = await renderPageForAI(strokes, PAGE_WIDTH, PAGE_HEIGHT);
          }
          const res = await reader({
            image: rendered.image,
            width: rendered.width,
            height: rendered.height,
            quality,
            noteType: n.type,
            existingTags,
          });
          read = res.blocks;
        }
        lastReadRef.current[index] = strokes;
        if (read.length === 0) {
          showToast("info", "No handwriting found on this page");
          return;
        }
        const old = (await kstore.listBlocks(noteIdRef.current)).filter((b) => b.page_id === pageId);
        // Boxes come back in the rendered image's pixels; map them to canvas units before saving.
        const found = region ? read.map((b) => ({ ...b, bbox: bboxToWorld(b.bbox, region) })) : read;
        const saved = await kstore.replacePageBlocks(noteIdRef.current, pageId, matchBlocks(old, found));
        await knRef.current.syncVerseRefs(saved);
        await knRef.current.reload();
        showToast("info", `Converted to text · ${read.length} ${read.length === 1 ? "paragraph" : "paragraphs"}`);
      } catch (err) {
        if (err instanceof AiError) {
          if (err.code === "unauthorized") {
            if (!opts.auto) showToast("error", err.message, { href: "/sign-in/", label: "Sign in" });
            else setToast(null);
          } else showToast("error", err.message);
        } else {
          console.error(err);
          showToast("error", err instanceof Error && err.message.startsWith("Could not save") ? err.message : "Reading failed. Try again");
        }
      } finally {
        readingRef.current = false;
        setReadingPage(null);
      }
    },
    [flush, showToast],
  );

  const autoReadRef = useRef<(index: number) => Promise<void>>(async () => {});
  const autoRead = useCallback(
    async (index: number) => {
      if (readingRef.current) {
        autoTimerRef.current = setTimeout(() => void autoReadRef.current(index), AUTO_READ_DELAY);
        return;
      }
      try {
        const settings = await getKnowledgeStore().getSettings();
        const n = noteRef.current;
        if (!settings.auto_read || !n) return;
        if (n.type === "journal" && settings.ask_before_ai_journal) return;
        const strokes = pagesRef.current[index];
        if (!strokes || strokes.length === 0 || lastReadRef.current[index] === strokes) return;
        await readPageAt(index, { auto: true });
      } catch (err) {
        console.error("auto read failed", err);
      }
    },
    [readPageAt],
  );

  useEffect(() => {
    autoReadRef.current = autoRead;
  });

  const commitPage = useCallback(
    (index: number, strokes: Stroke[]) => {
      const cur = pagesRef.current;
      const type = noteRef.current?.type ?? "";
      const last = strokes[strokes.length - 1];
      const added = strokes.length > (cur[index]?.length ?? 0);
      let addBlankPage = false;
      if (added && last && type === "journal") {
        if (isLongJournal(type, cur.length)) {
          // A long journal entry is one tall page: a stroke ending near the bottom makes it longer.
          const h0 = pageHeightsRef.current[0] ?? PAGE_HEIGHT;
          const grown = grownHeight(h0, strokesMaxY([last]));
          if (grown !== h0) {
            pageHeightsRef.current = [grown];
            setPageHeights([grown]);
          }
        } else if (index === cur.length - 1 && touchesPageBottom(last.points, PAGE_HEIGHT)) {
          // Older multi-page journals: writing in the bottom 15% of the last page adds a blank page.
          addBlankPage = true;
          savedRef.current[cur.length] = undefined;
          pageHeightsRef.current[cur.length] = PAGE_HEIGHT;
          setPageHeights(pageHeightsRef.current.slice());
        }
      }
      setHist((h) => {
        if (!h) return h;
        let next = h.present.map((p, i) => (i === index ? strokes : p));
        if (addBlankPage && next.length === cur.length) next = [...next, []];
        return pushHistory(h, next);
      });
      scheduleSave();
      currentPageRef.current = index;
      setCurrentPage(index);
      if (autoTimerRef.current) clearTimeout(autoTimerRef.current);
      autoTimerRef.current = setTimeout(() => {
        autoTimerRef.current = null;
        void autoRead(index);
      }, AUTO_READ_DELAY);
    },
    [scheduleSave, autoRead],
  );

  useEffect(
    () => () => {
      if (autoTimerRef.current) clearTimeout(autoTimerRef.current);
    },
    [],
  );

  const setView = useCallback((v: View) => {
    setViewState(v);
    setSelectedId(null);
    try {
      const url = new URL(window.location.href);
      if (v === "text") url.searchParams.set("view", "text");
      else url.searchParams.delete("view");
      window.history.replaceState(window.history.state, "", url);
    } catch {
      /* the view still switches without a URL update */
    }
  }, []);

  // Leave focus mode when the editor goes away.
  useEffect(() => () => setFocus(false), [setFocus]);

  // Focus mode: F toggles (when not typing), Esc exits.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      if (e.key === "Escape" && focus) {
        setFocus(false);
        return;
      }
      if (e.key.toLowerCase() !== "f") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      setFocus(!focus);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [focus, setFocus]);

  const readCurrent = (quality: ReadQuality) => void readPageAt(currentPageRef.current, { quality });

  const onScrollPages = (e: React.UIEvent<HTMLDivElement>) => {
    const root = e.currentTarget;
    const rr = root.getBoundingClientRect();
    let best = currentPageRef.current;
    let bestVisible = 0;
    root.querySelectorAll<HTMLElement>("[data-page-index]").forEach((el) => {
      const r = el.getBoundingClientRect();
      const visible = Math.min(r.bottom, rr.bottom) - Math.max(r.top, rr.top);
      if (visible > bestVisible) {
        bestVisible = visible;
        best = Number(el.dataset.pageIndex);
      }
    });
    currentPageRef.current = best;
    setCurrentPage(best);
  };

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

  const startLongPress = () => {
    const lp = longPressRef.current;
    lp.fired = false;
    if (lp.timer) clearTimeout(lp.timer);
    lp.timer = setTimeout(() => {
      lp.timer = null;
      lp.fired = true;
      readCurrent("careful");
    }, LONG_PRESS_MS);
  };
  const cancelLongPress = () => {
    const lp = longPressRef.current;
    if (lp.timer) clearTimeout(lp.timer);
    lp.timer = null;
  };

  const undo = useCallback(() => {
    setHist((h) => (h ? padPages(undoHistory(h), h.present.length) : h));
    scheduleSave();
  }, [scheduleSave]);

  const redo = useCallback(() => {
    setHist((h) => (h ? padPages(redoHistory(h), h.present.length) : h));
    scheduleSave();
  }, [scheduleSave]);

  const addPage = useCallback(
    (api?: ViewApi) => {
      const index = pagesRef.current.length;
      pageHeightsRef.current[index] = PAGE_HEIGHT;
      setPageHeights(pageHeightsRef.current.slice());
      setHist((h) => {
        if (!h) return h;
        savedRef.current[h.present.length] = undefined;
        return replacePresent(h, [...h.present, []]);
      });
      scheduleSave();
      // Bring the new page into view once it has been laid out.
      if (api) setTimeout(() => api.goToPage(index), 60);
    },
    [scheduleSave],
  );

  const onViewportChange = useCallback((v: Viewport) => {
    viewportRef.current = v;
    setViewport(v);
    saveView(noteIdRef.current, v, freeRotateRef.current);
  }, []);

  const onAllowRotate = useCallback((on: boolean) => {
    freeRotateRef.current = on;
    setFreeRotate(on);
    saveView(noteIdRef.current, viewportRef.current, on);
  }, []);

  const setLocked = useCallback((on: boolean) => {
    setLockedState(on);
    try {
      window.localStorage.setItem(LOCK_KEY, on ? "1" : "0");
    } catch {
      /* the lock still applies for this visit */
    }
  }, []);

  const onTitle = (value: string) => {
    setTitle(value);
    titleRef.current = { value, dirty: true };
    scheduleSave();
  };

  const patchNote = useCallback(
    (patch: { paper?: PaperId; pattern?: PatternId }) => {
      setNote((n) => (n ? { ...n, ...patch } : n));
      setSaveState("saving");
      const store = storeRef.current;
      if (!store) return;
      store
        .updateNote(noteIdRef.current, patch)
        .then(() => setSaveState((s) => (s === "saving" && !timerRef.current ? "saved" : s)))
        .catch((err) => {
          console.error(err);
          setSaveState("error");
        });
    },
    [],
  );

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
  if (loadState !== "ready" || !note || !pages || !hist) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-black text-[#EDEDED]">
        <p className="font-serif text-xl font-semibold">{loadState === "error" ? "Could not open this note" : "Note not found"}</p>
        <Link href="/" className="flex h-11 items-center rounded-xl border border-[#2A2A2A] px-4 text-sm font-medium hover:bg-[#141414]">
          Back to home
        </Link>
      </div>
    );
  }

  const pageBlocks = (i: number): Block[] => {
    const id = pageIds[i];
    return id ? kn.blocks.filter((b) => b.page_id === id).sort((a, b) => a.order - b.order) : [];
  };
  const hasAnyBlocks = kn.blocks.length > 0;
  const selected = selectedId ? kn.blocks.find((b) => b.id === selectedId) : undefined;
  const refFor = (b: Block): string => {
    const pi = Math.max(0, pageIds.indexOf(b.page_id ?? undefined));
    const n = pageBlocks(pi).findIndex((x) => x.id === b.id);
    return isLongJournal(note.type, pages.length) ? `${n + 1}` : `${pi + 1}.${n + 1}`;
  };
  const reading = readingPage !== null;
  const freeform = note.type === "freeform";
  const long = isLongJournal(note.type, pages.length);
  const currentHasInk = (pages[Math.min(currentPage, pages.length - 1)] ?? []).length > 0;

  const segBase = "flex h-9 items-center gap-2 rounded-lg px-3 text-[13px] font-medium md:px-3.5 md:text-sm";

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-black text-[#EDEDED]">
      {!focus && (
      <header className="flex shrink-0 items-center gap-1.5 border-b border-[#1A1A1A] px-3 pb-2 pt-3 md:gap-3 md:px-5">
        <Link
          href="/"
          aria-label="Back"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-[#141414]"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </Link>
        <HwInput
          label="Note title"
          wrapperClassName="relative block min-w-0 flex-1"
          value={title}
          onChange={(e) => onTitle(e.target.value)}
          aria-label="Note title"
          placeholder="Untitled"
          className="h-11 w-full min-w-0 rounded-lg bg-transparent px-2 font-serif text-xl font-semibold text-white placeholder:text-[#6B6B6B]"
        />
        <span
          role="status"
          aria-live="polite"
          data-testid="save-status"
          className={`shrink-0 text-xs max-md:sr-only md:pr-1 ${saveState === "error" ? "text-[#FF7B72]" : "text-[#9A9A9A]"}`}
        >
          {saveState === "saving" ? "Saving…" : saveState === "error" ? "Not saved" : "Saved"}
        </span>

        <div role="group" aria-label="View" className="flex shrink-0 gap-0.5 rounded-xl border border-[#1F1F1F] bg-[#0D0D0D] p-[3px]">
          <button
            type="button"
            aria-pressed={view === "ink"}
            onClick={() => setView("ink")}
            className={`${segBase} ${view === "ink" ? "bg-[#1C1C1C] text-white" : "text-[#9A9A9A] hover:text-white"}`}
          >
            <span className="hidden md:inline">
              <InkPenIcon size={16} />
            </span>
            Ink
          </button>
          <button
            type="button"
            aria-pressed={view === "text"}
            onClick={() => setView("text")}
            className={`${segBase} ${view === "text" ? "bg-[#1C1C1C] text-white" : "text-[#9A9A9A] hover:text-white"}`}
          >
            <span className="hidden md:inline">
              <TextLinesIcon size={16} />
            </span>
            Text
          </button>
        </div>

        <button
          type="button"
          aria-label="Focus mode"
          aria-pressed={focus}
          title="Focus mode (F)"
          onClick={() => setFocus(true)}
          className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-[#1F1F1F] px-0 text-sm font-medium text-[#EDEDED] hover:bg-[#141414] md:px-3.5"
        >
          <FocusIcon size={16} />
          <span className="hidden md:inline">Focus</span>
        </button>

        <button
          type="button"
          aria-label="Convert to text"
          title="Convert to text (hold to re-read carefully)"
          disabled={reading}
          onPointerDown={startLongPress}
          onPointerUp={cancelLongPress}
          onPointerLeave={cancelLongPress}
          onPointerCancel={cancelLongPress}
          onContextMenu={(e) => e.preventDefault()}
          onClick={() => {
            if (longPressRef.current.fired) {
              longPressRef.current.fired = false;
              return;
            }
            readCurrent("fast");
          }}
          className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-[#262626] px-0 text-sm font-medium text-[#EDEDED] hover:bg-[#141414] disabled:opacity-60 md:px-4"
        >
          <ConvertIcon size={20} />
          <span className="hidden md:inline">{reading ? "Reading…" : "Convert to text"}</span>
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
              <button
                type="button"
                role="menuitem"
                disabled={reading || !currentHasInk}
                onClick={() => {
                  setMenuOpen(false);
                  readCurrent("careful");
                }}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-[#141414] disabled:opacity-40"
              >
                <RefreshIcon size={18} />
                Re-read carefully
              </button>
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={showAreas}
                disabled={view !== "ink" || !hasAnyBlocks}
                onClick={() => {
                  setShowAreas((v) => !v);
                  setMenuOpen(false);
                }}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-[#141414] disabled:opacity-40"
              >
                <SlidersIcon size={18} />
                <span className="flex-1">Show text areas</span>
                <span aria-hidden="true" className="text-xs text-[#9A9A9A]">
                  {showAreas ? "On" : "Off"}
                </span>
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
            title="Exit focus mode (Esc)"
            data-testid="exit-focus"
            className="absolute right-3 top-3 z-20 flex h-11 items-center gap-2 rounded-xl border border-[#262626] bg-[#0A0A0A]/90 px-3.5 text-sm font-medium text-[#EDEDED] backdrop-blur hover:bg-[#141414]"
          >
            <FocusIcon size={16} />
            Exit focus
          </button>
        )}
        {view === "ink" ? (
          <ViewportCanvas
            mode={freeform ? "freeform" : "pages"}
            pages={freeform ? pages.slice(0, 1) : pages}
            pageHeights={pageHeights}
            onChange={commitPage}
            paper={note.paper}
            pattern={note.pattern}
            tool={tool}
            color={color}
            size={size}
            penOnly={penOnly}
            viewport={viewport}
            onViewportChange={onViewportChange}
            allowRotate={freeform ? freeRotate : true}
            locked={locked}
            maxPageWidth={focus ? 860 : 1100}
            pageLabels={note.type === "journal" && !long}
            onActivePage={(i) => {
              currentPageRef.current = i;
              setCurrentPage(i);
            }}
            renderPageOverlay={(i) => (
              <>
                {showAreas && (
                  <AreasOverlay
                    blocks={pageBlocks(i)}
                    paper={note.paper}
                    height={pageHeights[i] ?? PAGE_HEIGHT}
                    selectedId={selectedId}
                    onOpen={setSelectedId}
                  />
                )}
                {i === 0 && dearGod && (
                  <span
                    aria-hidden="true"
                    data-testid="dear-god"
                    className="pointer-events-none absolute font-hand leading-none"
                    // Page units (the page is 1000 wide at any size). Sits on the second dot row, from the second dot column.
                    style={{ left: 64, top: 36, fontSize: 56, color: PAPERS[note.paper].ink, opacity: 0.4 }}
                  >
                    Dear God,
                  </span>
                )}
              </>
            )}
            hud={(info) => (
              <ViewHud
                info={info}
                mode={freeform ? "freeform" : "pages"}
                paper={note.paper}
                locked={locked}
                onLocked={setLocked}
                allowRotate={freeform ? freeRotate : true}
                onAllowRotate={onAllowRotate}
                onAddPage={freeform || long ? undefined : () => addPage(info.api)}
                strokes={pages[0]}
              />
            )}
          />
        ) : (
        <div className="h-full overflow-y-auto overscroll-contain" data-testid="page-scroller" onScroll={onScrollPages}>
            <div className="mx-auto w-full max-w-[900px] px-3 pb-12 pt-3">
              <p className="m-0 px-1 pb-3 text-[13px] text-[#9A9A9A]">
                Edit any paragraph. Tap the tag button on a paragraph to tag or link it.
              </p>
              <TextView
                note={note}
                pageInk={pages.map((s) => s.length > 0)}
                pageIds={pageIds}
                long={long}
                blocks={kn.blocks}
                blockTags={kn.blockTags}
                tags={kn.tags}
                links={kn.links}
                selectedId={selectedId}
                readingPage={readingPage}
                verseRefs={kn.verseRefs}
                translation={kn.translation}
                categories={kn.categories}
                onTrackPrayer={(id, c) => void kn.trackPrayer(id, c)}
                onDismissPrayer={(id) => void kn.dismissPrayer(id)}
                onOpenBlock={setSelectedId}
                onSetText={kn.setText}
                onAccept={(id, name) => void kn.acceptSuggestion(id, name)}
                onReadPage={(i) => void readPageAt(i)}
              />
            </div>
        </div>
        )}

        {view === "ink" && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-2">
            <div className="pointer-events-auto max-w-full">
              <Toolbar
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
            </div>
          </div>
        )}

        <Toast toast={toast} onClose={closeToast} />
      </div>

      {selected && (
        <BlockSheet
          block={selected}
          refLabel={refFor(selected)}
          noteId={noteId}
          knowledge={kn}
          onClose={() => setSelectedId(null)}
        />
      )}

      {confirmRead && (
        <ConfirmDialog
          title="Send this page to the AI to read?"
          body="Journal pages are private."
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
            void readPageAt(req.index, { quality: req.quality, confirmed: true });
          }}
        />
      )}
    </div>
  );
}
