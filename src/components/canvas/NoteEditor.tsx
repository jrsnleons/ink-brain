"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getStore, type Note, type NotesStore } from "@/lib/data";
import type { PaperId, PatternId } from "@/lib/paper";
import { PAGE_HEIGHT, PAGE_WIDTH, type Stroke } from "@/lib/ink/types";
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
import { InkCanvas, type CanvasTool } from "./InkCanvas";
import { Toolbar, colorFor, sizeFor } from "./Toolbar";
import { createDevStore } from "./devStore";

const SAVE_DELAY = 800;

let cachedStore: NotesStore | null = null;
function resolveStore(): NotesStore {
  if (cachedStore) return cachedStore;
  try {
    cachedStore = getStore();
  } catch (err) {
    console.warn("getStore() unavailable, using in-memory dev store", err);
    cachedStore = createDevStore();
  }
  return cachedStore;
}

type Pages = Stroke[][];
type SaveState = "saved" | "saving" | "error";

/** After undo/redo, keep every page that exists now (pages added later are emptied, not dropped). */
function padPages(h: History<Pages>, count: number): History<Pages> {
  if (h.present.length >= count) return h;
  const extra = Array.from({ length: count - h.present.length }, (): Stroke[] => []);
  return replacePresent(h, [...h.present, ...extra]);
}

export function NoteEditor({ noteId }: { noteId: string }) {
  const [note, setNote] = useState<Note | null>(null);
  const [title, setTitle] = useState("");
  const [hist, setHist] = useState<History<Pages> | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [saveState, setSaveState] = useState<SaveState>("saved");

  const [tool, setTool] = useState<CanvasTool>("pen");
  const [colorSlot, setColorSlot] = useState(0);
  const [sizeStep, setSizeStep] = useState(1);
  const [penOnly, setPenOnly] = useState(true);

  const storeRef = useRef<NotesStore | null>(null);
  const pagesRef = useRef<Pages>([]);
  const savedRef = useRef<Array<Stroke[] | undefined>>([]);
  const pageIdsRef = useRef<Array<string | undefined>>([]);
  const titleRef = useRef({ value: "", dirty: false });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const noteIdRef = useRef(noteId);

  useEffect(() => {
    pagesRef.current = hist?.present ?? [];
  }, [hist]);

  // Load.
  useEffect(() => {
    let cancelled = false;
    noteIdRef.current = noteId;
    (async () => {
      try {
        const store = resolveStore();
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
        for (const p of pages) {
          strokes[p.index] = p.strokes ?? [];
          ids[p.index] = p.id;
        }
        pageIdsRef.current = ids;
        savedRef.current = strokes.slice();
        pagesRef.current = strokes;
        titleRef.current = { value: n.title, dirty: false };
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
  }, [noteId]);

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
          width: PAGE_WIDTH,
          height: PAGE_HEIGHT,
        });
        pageIdsRef.current[i] = saved.id;
        savedRef.current[i] = strokes;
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

  const commitPage = useCallback(
    (index: number, strokes: Stroke[]) => {
      setHist((h) => (h ? pushHistory(h, h.present.map((p, i) => (i === index ? strokes : p))) : h));
      scheduleSave();
    },
    [scheduleSave],
  );

  const undo = useCallback(() => {
    setHist((h) => (h ? padPages(undoHistory(h), h.present.length) : h));
    scheduleSave();
  }, [scheduleSave]);

  const redo = useCallback(() => {
    setHist((h) => (h ? padPages(redoHistory(h), h.present.length) : h));
    scheduleSave();
  }, [scheduleSave]);

  const addPage = useCallback(() => {
    setHist((h) => {
      if (!h) return h;
      savedRef.current[h.present.length] = undefined;
      return replacePresent(h, [...h.present, []]);
    });
    scheduleSave();
  }, [scheduleSave]);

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

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-black text-[#EDEDED]">
      <header className="flex shrink-0 items-center gap-2 px-3 pb-2 pt-3">
        <Link
          href="/"
          aria-label="Back"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-[#141414]"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </Link>
        <input
          value={title}
          onChange={(e) => onTitle(e.target.value)}
          aria-label="Note title"
          placeholder="Untitled"
          className="h-11 min-w-0 flex-1 rounded-lg bg-transparent px-2 font-serif text-xl font-semibold text-white placeholder:text-[#6B6B6B]"
        />
        <span
          role="status"
          aria-live="polite"
          data-testid="save-status"
          className={`shrink-0 pr-2 text-xs ${saveState === "error" ? "text-[#FF7B72]" : "text-[#9A9A9A]"}`}
        >
          {saveState === "saving" ? "Saving…" : saveState === "error" ? "Not saved" : "Saved"}
        </span>
      </header>

      <div className="relative min-h-0 flex-1">
        <div className="h-full overflow-y-auto overscroll-contain" data-testid="page-scroller">
          <div className="mx-auto w-full max-w-[1100px] px-3 pb-28 pt-1">
            {pages.map((strokes, i) => (
              <div key={i} className="mb-4 overflow-hidden rounded-2xl" data-testid={`page-${i}`}>
                <InkCanvas
                  paper={note.paper}
                  pattern={note.pattern}
                  strokes={strokes}
                  onChange={(s) => commitPage(i, s)}
                  tool={tool}
                  color={color}
                  size={size}
                  penOnly={penOnly}
                />
              </div>
            ))}
            <button
              type="button"
              onClick={addPage}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[#2A2A2A] text-sm font-medium text-[#BDBDBD] hover:bg-[#0A0A0A] hover:text-white"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
              Add page
            </button>
          </div>
        </div>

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
      </div>
    </div>
  );
}
