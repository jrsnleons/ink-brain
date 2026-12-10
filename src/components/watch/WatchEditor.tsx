"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HwInput } from "@/components/handwriting/HandwritingField";
import type { ViewTool } from "@/components/canvas/InkCanvas";
import { useTapUndo } from "@/components/canvas/GesturePill";
import { Toolbar } from "@/components/canvas/Toolbar";
import { ViewHud } from "@/components/canvas/ViewHud";
import { ViewportCanvas, type HudInfo, type ViewApi } from "@/components/canvas/ViewportCanvas";
import { useToolbarLayout } from "@/components/canvas/toolbarLayout";
import { toolStyle, useToolSettings } from "@/lib/tools/settings";
import { useAuth } from "@/lib/auth";
import { getStore, type Note, type NotesStore } from "@/lib/data";
import { createTitleCommitter, type LinkStore, type TitleCommitter } from "@/lib/links/service";
import { canRedo, canUndo, createHistory, pushHistory, redoHistory, replacePresent, undoHistory, type History } from "@/lib/ink/history";
import { PAGE_HEIGHT, PAGE_WIDTH, type Stroke, type Viewport } from "@/lib/ink/types";
import { freeformPageSize } from "@/lib/viewport/freeform";
import { pageTops } from "@/lib/viewport/layout";
import { loadLock, loadView, saveLock, saveView } from "@/lib/viewport/saved";
import { PAPERS, type PaperId, type PatternId } from "@/lib/paper";
import { formatTime, parseYouTubeId, watchUrl, type YTPlayer } from "@/lib/youtube";
import { VideoPip } from "./VideoPip";
import { groupTimedLines } from "./timeLines";
import { freeformLabelBoxes, labelsInView, pageLabelBoxes, pageViewRect } from "./labelLayout";

const SAVE_DELAY = 800;

type Pages = Stroke[][];
type SaveState = "saved" | "saving" | "error";

function padPages(h: History<Pages>, count: number): History<Pages> {
  if (h.present.length >= count) return h;
  const extra = Array.from({ length: count - h.present.length }, (): Stroke[] => []);
  return replacePresent(h, [...h.present, ...extra]);
}

/** How far past the screen edge a label is still drawn, in screen heights, so it is there before it scrolls in. */
const LABEL_PAD = 0.25;

/**
 * Video time of each written line. The labels are laid out in page units inside the page, so the view's transform
 * moves and scales them with the ink; only the ones near the screen are drawn. They are plain text and never seek the video.
 */
function MarginTimes({
  strokes,
  paper,
  freeform,
  pageTop,
  hud,
}: {
  strokes: Stroke[];
  paper: PaperId;
  freeform: boolean;
  /** Top of this page in the column (0 on a freeform canvas). */
  pageTop: number;
  hud: HudInfo | null;
}) {
  const boxes = useMemo(() => {
    const lines = groupTimedLines(strokes);
    return freeform ? freeformLabelBoxes(lines) : pageLabelBoxes(lines);
  }, [strokes, freeform]);
  if (boxes.length === 0) return null;
  const rect = hud ? pageViewRect(hud.corners, pageTop) : null;
  const shown = labelsInView(boxes, rect, rect ? rect.h * LABEL_PAD : 0);
  if (shown.length === 0) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 select-none" data-testid="margin-times">
      {shown.map((l) => (
        <span
          key={l.key}
          data-testid="margin-time"
          className="absolute flex items-center justify-end font-mono font-semibold tabular-nums leading-none"
          style={{
            left: l.x,
            top: l.y,
            width: l.width,
            transform: "translateY(-50%)",
            fontSize: l.fontSize,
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

  const [tool, setTool] = useState<ViewTool>("pen");
  const toolSettings = useToolSettings();
  const { insets } = useToolbarLayout();
  const [penOnly, setPenOnly] = useState(true);

  const [showVideo, setShowVideo] = useState(true);
  const [playerReady, setPlayerReady] = useState(false);
  const playerRef = useRef<YTPlayer | null>(null);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [locked, setLockedState] = useState(false);

  const storeRef = useRef<NotesStore | null>(null);
  const pagesRef = useRef<Pages>([]);
  const savedRef = useRef<Array<Stroke[] | undefined>>([]);
  const pageIdsRef = useRef<Array<string | undefined>>([]);
  const titleRef = useRef({ value: "", dirty: false });
  const committerRef = useRef<TitleCommitter | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const noteIdRef = useRef(noteId);
  const freeformRef = useRef(false);

  useEffect(() => {
    pagesRef.current = hist?.present ?? [];
  }, [hist]);

  useEffect(() => {
    freeformRef.current = note?.layout === "freeform";
  }, [note]);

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
        committerRef.current = createTitleCommitter(store as unknown as LinkStore & Parameters<typeof createTitleCommitter>[0], noteId, n.title);
        setViewport(loadView(noteId));
        setLockedState(loadLock());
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
          ...(freeformRef.current ? freeformPageSize(strokes) : { width: PAGE_WIDTH, height: PAGE_HEIGHT }),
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
  const addPage = useCallback(
    (api?: ViewApi) => {
      const index = pagesRef.current.length;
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
    setViewport(v);
    saveView(noteIdRef.current, v);
  }, []);
  const setLocked = useCallback((on: boolean) => {
    setLockedState(on);
    saveLock(on);
  }, []);
  const tapUndo = useTapUndo({
    canUndo: !!hist && canUndo(hist),
    canRedo: !!hist && canRedo(hist),
    undo,
    redo,
  });

  /** On blur or leave: save, then rewrite [[links]] that used the old title (only for a real, settled rename). */
  const commitTitle = useCallback(async () => {
    await doFlush();
    const c = committerRef.current;
    if (!c || titleRef.current.dirty) return;
    await c.commit(titleRef.current.value).catch((err) => console.error("link rewrite failed", err));
  }, [doFlush]);

  useEffect(() => {
    const onPageHide = () => void commitTitle();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      void commitTitle();
    };
  }, [commitTitle]);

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
  const style = toolStyle(tool === "highlighter" ? "highlighter" : "pen", toolSettings);
  const color = style.color;
  const size = style.width;
  const videoId = note?.video_url ? parseYouTubeId(note.video_url) : null;
  const freeform = note?.layout === "freeform";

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
          onBlur={() => void commitTitle()}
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
        {videoId && (
          <a
            href={watchUrl(videoId)}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden shrink-0 text-xs text-[#6B6B6B] underline-offset-2 hover:underline lg:block"
          >
            Open on YouTube
          </a>
        )}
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
        <div className="h-full" style={{ paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: insets.bottom }} data-testid="canvas-area">
          <ViewportCanvas
            mode={freeform ? "freeform" : "pages"}
            pages={freeform ? pages.slice(0, 1) : pages}
            onChange={commitPage}
            paper={note.paper}
            pattern={note.pattern}
            tool={tool}
            color={color}
            size={size}
            penOnly={penOnly}
            strokeMeta={playerReady ? strokeMeta : undefined}
            viewport={viewport}
            onViewportChange={onViewportChange}
            onTapGesture={tapUndo.onTapGesture}
            locked={locked}
            maxPageWidth={1100}
            renderPageOverlay={(i, hud) => (
              <MarginTimes
                strokes={pages[i] ?? []}
                paper={note.paper}
                freeform={freeform}
                pageTop={freeform ? 0 : (pageTops(undefined, pages.length)[i] ?? 0)}
                hud={hud}
              />
            )}
            hud={(info) => (
              <ViewHud
                info={info}
                mode={freeform ? "freeform" : "pages"}
                paper={note.paper}
                locked={locked}
                onLocked={setLocked}
                onAddPage={freeform ? undefined : () => addPage(info.api)}
                strokes={pages[0]}
              />
            )}
          />
        </div>

        {!videoId && (
          <p
            role="alert"
            className="absolute left-3 top-3 z-10 m-0 max-w-[min(30rem,calc(100%-1.5rem))] rounded-xl border border-[#5A2A2A] bg-[#1A0D0D] px-3 py-2 text-[13px] text-[#F5A3A3]"
          >
            This note has no valid YouTube link, so there is no video to show. You can still write.
          </p>
        )}

        <Toolbar
          floating
          lasso
          tool={tool}
          onTool={setTool}
          paper={note.paper}
          onPaper={(paper) => patchNote({ paper })}
          pattern={note.pattern}
          onPattern={(pattern) => patchNote({ pattern })}
          penOnly={penOnly}
          onPenOnly={setPenOnly}
          canUndo={canUndo(hist)}
          canRedo={canRedo(hist)}
          onUndo={undo}
          onRedo={redo}
        />

        {tapUndo.pill}

        {videoId && showVideo && (
          <VideoPip noteId={noteId} videoId={videoId} title={title} onPlayer={onPlayer} onClose={() => setShowVideo(false)} />
        )}
      </div>
    </div>
  );
}
