"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HwInput } from "@/components/handwriting/HandwritingField";
import { InkCanvas, type CanvasTool } from "@/components/canvas/InkCanvas";
import { Toolbar, colorFor, sizeFor } from "@/components/canvas/Toolbar";
import { useAuth } from "@/lib/auth";
import { getStore, type Note, type NotesStore } from "@/lib/data";
import { canRedo, canUndo, createHistory, pushHistory, redoHistory, replacePresent, undoHistory, type History } from "@/lib/ink/history";
import { PAGE_HEIGHT, PAGE_WIDTH, type Stroke } from "@/lib/ink/types";
import { PAPERS, type PaperId, type PatternId } from "@/lib/paper";
import { formatTime, parseYouTubeId, watchUrl, type YTPlayer } from "@/lib/youtube";
import { VideoPip } from "./VideoPip";
import { groupTimedLines } from "./timeLines";

const SAVE_DELAY = 800;

type Pages = Stroke[][];
type SaveState = "saved" | "saving" | "error";

function padPages(h: History<Pages>, count: number): History<Pages> {
  if (h.present.length >= count) return h;
  const extra = Array.from({ length: count - h.present.length }, (): Stroke[] => []);
  return replacePresent(h, [...h.present, ...extra]);
}

/** Video time of each written line, shown in the left margin. Labels are plain text: they never seek the video. */
function MarginTimes({ strokes, paper }: { strokes: Stroke[]; paper: PaperId }) {
  const lines = useMemo(() => groupTimedLines(strokes), [strokes]);
  if (lines.length === 0) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 select-none" data-testid="margin-times">
      {lines.map((l, i) => (
        <span
          key={i}
          data-testid="margin-time"
          className="absolute left-0 flex items-center justify-end font-mono font-semibold tabular-nums leading-none"
          style={{
            top: `${(l.y / PAGE_HEIGHT) * 100}%`,
            width: `${(104 / PAGE_WIDTH) * 100}%`,
            transform: "translateY(-50%)",
            fontSize: "max(8px, 1.55cqw)",
            color: PAPERS[paper].accent,
          }}
        >
          {formatTime(l.time)}
        </span>
      ))}
    </div>
  );
}

export function WatchEditor({ noteId }: { noteId: string }) {
  const { status: authStatus } = useAuth();
  const [note, setNote] = useState<Note | null>(null);
  const [title, setTitle] = useState("");
  const [hist, setHist] = useState<History<Pages> | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [saveState, setSaveState] = useState<SaveState>("saved");

  const [tool, setTool] = useState<CanvasTool>("pen");
  const [colorSlot, setColorSlot] = useState(0);
  const [sizeStep, setSizeStep] = useState(1);
  const [penOnly, setPenOnly] = useState(true);

  const [showVideo, setShowVideo] = useState(true);
  const [playerReady, setPlayerReady] = useState(false);
  const playerRef = useRef<YTPlayer | null>(null);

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

  const patchNote = useCallback((patch: { paper?: PaperId; pattern?: PatternId }) => {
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
  }, []);

  const onPlayer = useCallback((p: YTPlayer | null) => {
    playerRef.current = p;
    setPlayerReady(!!p);
  }, []);

  // Stamp each new stroke with the video time. Without a ready player, strokes carry no time.
  const strokeMeta = useCallback(() => {
    const p = playerRef.current;
    if (!p) return {};
    try {
      const t = p.getCurrentTime();
      return Number.isFinite(t) ? { video_time_s: Math.round(t * 10) / 10 } : {};
    } catch {
      return {};
    }
  }, []);

  const pages = hist?.present;
  const color = useMemo(() => (note ? colorFor(tool, note.paper, colorSlot) : undefined), [tool, note, colorSlot]);
  const size = sizeFor(tool, sizeStep);
  const videoId = note?.video_url ? parseYouTubeId(note.video_url) : null;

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
      <header className="flex shrink-0 items-center gap-1.5 border-b border-[#1A1A1A] px-3 pb-2 pt-3 md:gap-3 md:px-5">
        <Link href="/watch/" aria-label="Back" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-[#141414]">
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
        <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-[#161616] px-2.5 py-1.5 text-xs text-[#CFCFCF] xl:flex">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="13" r="8" />
            <path d="M12 9v4l2 2" />
          </svg>
          Each line gets the video time you wrote it
        </span>
        {videoId && !showVideo && (
          <button
            type="button"
            onClick={() => setShowVideo(true)}
            className="flex h-11 shrink-0 items-center gap-2 rounded-xl bg-[#A78BFA] px-3.5 text-sm font-semibold text-[#0A0A0A]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="5" width="18" height="14" rx="3" />
              <path d="m10 9 5 3-5 3z" />
            </svg>
            <span className="max-sm:sr-only">Show video</span>
          </button>
        )}
      </header>

      <div className="relative min-h-0 flex-1">
        <div className="h-full overflow-y-auto overscroll-contain" data-testid="page-scroller">
          <div className="mx-auto w-full max-w-[1100px] px-2 pb-28 pt-2 md:px-3 md:pt-3">
            {!videoId && (
              <p role="alert" className="mb-3 rounded-xl border border-[#5A2A2A] bg-[#1A0D0D] px-3 py-2 text-[13px] text-[#F5A3A3]">
                This note has no valid YouTube link, so there is no video to show. You can still write.
              </p>
            )}
            {pages.map((strokes, i) => (
              <div
                key={i}
                className="relative mb-4 overflow-hidden rounded-2xl"
                style={{ containerType: "inline-size" }}
                data-testid={`page-${i}`}
                data-page-index={i}
              >
                <InkCanvas
                  paper={note.paper}
                  pattern={note.pattern}
                  strokes={strokes}
                  onChange={(s) => commitPage(i, s)}
                  tool={tool}
                  color={color}
                  size={size}
                  penOnly={penOnly}
                  strokeMeta={playerReady ? strokeMeta : undefined}
                />
                <MarginTimes strokes={strokes} paper={note.paper} />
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
            {videoId && (
              <p className="mt-3 text-center text-xs text-[#6B6B6B]">
                <a href={watchUrl(videoId)} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
                  Open this video on YouTube
                </a>
              </p>
            )}
          </div>
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center px-2">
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

        {videoId && showVideo && (
          <VideoPip noteId={noteId} videoId={videoId} title={title} onPlayer={onPlayer} onClose={() => setShowVideo(false)} />
        )}
      </div>
    </div>
  );
}
