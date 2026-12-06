"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { PLAYER_HOST, formatTime, loadIframeApi, watchUrl, type YTPlayer } from "@/lib/youtube";

export type PipSize = "S" | "M" | "L";
const WIDTHS: Record<PipSize, number> = { S: 320, M: 480, L: 640 };
const MINI_W = 360;
const EDGE = 8;

type Layout = { x: number | null; y: number | null; size: PipSize; mini: boolean; t: number };
const DEFAULT_LAYOUT: Layout = { x: null, y: null, size: "S", mini: false, t: 0 };

const storageKey = (noteId: string) => `inkbrain.pip.${noteId}`;

function readLayout(noteId: string): Layout {
  try {
    const raw = window.localStorage.getItem(storageKey(noteId));
    // First time on a phone: start as the mini bar so the page stays visible.
    if (!raw) return window.innerWidth < 640 ? { ...DEFAULT_LAYOUT, mini: true } : DEFAULT_LAYOUT;
    const j = JSON.parse(raw) as Partial<Layout>;
    return {
      x: typeof j.x === "number" ? j.x : null,
      y: typeof j.y === "number" ? j.y : null,
      size: j.size === "M" || j.size === "L" ? j.size : "S",
      mini: j.mini === true,
      t: typeof j.t === "number" && j.t > 0 ? j.t : 0,
    };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

function writeLayout(noteId: string, l: Layout) {
  try {
    window.localStorage.setItem(storageKey(noteId), JSON.stringify(l));
  } catch {
    /* position just is not remembered */
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

export interface VideoPipProps {
  noteId: string;
  videoId: string;
  title: string;
  /** Called with the live player once it is ready, and with null when it goes away. */
  onPlayer(p: YTPlayer | null): void;
  /** Close the window (the parent shows a "Show video" button). */
  onClose(): void;
}

function Icon({ children, size = 18, fill = false, sw = 2 }: { children: ReactNode; size?: number; fill?: boolean; sw?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ? "currentColor" : "none"}
      stroke={fill ? "none" : "currentColor"}
      strokeWidth={sw}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}
const PlayIcon = ({ size = 16 }: { size?: number }) => (
  <Icon size={size} fill>
    <path d="M8 5v14l11-7z" />
  </Icon>
);
const PauseIcon = ({ size = 16 }: { size?: number }) => (
  <Icon size={size} fill>
    <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
  </Icon>
);

const btn =
  "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#CFCFCF] hover:bg-[#1A1A1A] hover:text-white";

const ERROR_TEXT: Record<number, string> = {
  2: "That video link looks wrong.",
  5: "The video could not be played in this player.",
  100: "This video is unavailable or private.",
  101: "The owner does not allow this video to play outside YouTube.",
  150: "The owner does not allow this video to play outside YouTube.",
};

/** True when a key press belongs to the focused element: text fields, sliders, and (for Space) buttons and links. */
function keyBelongsToTarget(t: EventTarget | null, space: boolean): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  if (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return true;
  return space && /^(BUTTON|A)$/.test(el.tagName);
}

export function VideoPip({ noteId, videoId, title, onPlayer, onClose }: VideoPipProps) {
  const boundsRef = useRef<HTMLDivElement>(null);
  const winRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const [initial] = useState(() => readLayout(noteId));
  const layoutRef = useRef<Layout>(initial);
  const scrubbing = useRef(false);
  const drag = useRef<{ id: number; dx: number; dy: number } | null>(null);

  const [layout, setLayoutState] = useState<Layout>(initial);
  const [bounds, setBounds] = useState({ w: 0, h: 0 });
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [dragging, setDragging] = useState(false);

  const onPlayerRef = useRef(onPlayer);
  useEffect(() => {
    onPlayerRef.current = onPlayer;
  });

  const setLayout = useCallback(
    (patch: Partial<Layout>) => {
      const next = { ...layoutRef.current, ...patch };
      layoutRef.current = next;
      setLayoutState(next);
      writeLayout(noteId, next);
    },
    [noteId],
  );

  // Parent bounds (the notepad area) and the window's own size.
  useEffect(() => {
    const parent = boundsRef.current?.parentElement;
    if (!parent) return;
    const measure = () => {
      const r = parent.getBoundingClientRect();
      setBounds({ w: Math.round(r.width), h: Math.round(r.height) });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    measure();
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const el = winRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: Math.round(el.offsetWidth), h: Math.round(el.offsetHeight) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The player. Created once per video; collapsing or resizing never remounts it.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let player: YTPlayer | null = null;
    const mount = document.createElement("div");
    host.appendChild(mount);
    setError(null);
    setReady(false);
    loadIframeApi()
      .then((YT) => {
        if (cancelled) return;
        const start = Math.floor(layoutRef.current.t);
        player = new YT.Player(mount, {
          videoId,
          host: PLAYER_HOST,
          width: "100%",
          height: "100%",
          playerVars: { playsinline: 1, rel: 0, controls: 0, disablekb: 1, modestbranding: 1, iv_load_policy: 3, fs: 0, ...(start > 0 ? { start } : {}) },
          events: {
            onReady: (e) => {
              if (cancelled) return;
              playerRef.current = e.target;
              setDur(e.target.getDuration() || 0);
              setReady(true);
              onPlayerRef.current(e.target);
            },
            onStateChange: (e) => {
              if (!cancelled) setPlaying(e.data === 1 || e.data === 3);
            },
            onError: (e) => {
              if (!cancelled) setError(ERROR_TEXT[e.data ?? 0] ?? "This video cannot be played.");
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) setError("Could not reach YouTube. Check your connection.");
      });
    return () => {
      cancelled = true;
      const p = playerRef.current;
      if (p) {
        try {
          const t = p.getCurrentTime();
          if (Number.isFinite(t)) writeLayout(noteId, { ...layoutRef.current, t });
        } catch {
          /* player already gone */
        }
      }
      playerRef.current = null;
      onPlayerRef.current(null);
      try {
        player?.destroy();
      } catch {
        /* ignore */
      }
      mount.remove();
      host.replaceChildren();
    };
  }, [videoId, noteId, attempt]);

  // Poll position 4x a second.
  useEffect(() => {
    if (!ready) return;
    let lastSaved = -1;
    const id = window.setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      const t = p.getCurrentTime();
      const d = p.getDuration();
      if (!scrubbing.current) setCur(t);
      if (d > 0) setDur(d);
      setPlaying(p.getPlayerState() === 1);
      const bucket = Math.floor(t / 5);
      if (bucket !== lastSaved) {
        lastSaved = bucket;
        layoutRef.current = { ...layoutRef.current, t };
        writeLayout(noteId, layoutRef.current);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [ready, noteId]);

  const toggle = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    if (p.getPlayerState() === 1) {
      p.pauseVideo();
      setPlaying(false);
    } else {
      p.playVideo();
      setPlaying(true);
    }
  }, []);

  const skip = useCallback((delta: number) => {
    const p = playerRef.current;
    if (!p) return;
    const d = p.getDuration() || Infinity;
    const t = clamp(p.getCurrentTime() + delta, 0, d);
    p.seekTo(t, true);
    setCur(t);
  }, []);

  // Keyboard: Space play/pause, arrows +-10s (not while typing or on a control).
  useEffect(() => {
    if (!ready) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      if (keyBelongsToTarget(e.target, e.key === " " || e.code === "Space")) return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        skip(-10);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        skip(10);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [ready, toggle, skip]);

  // Geometry.
  const mini = layout.mini;
  const width = mini ? Math.min(MINI_W, bounds.w - EDGE * 2) : Math.min(WIDTHS[layout.size], bounds.w - EDGE * 2);
  const w = Math.max(200, width);
  const rawX = layout.x ?? bounds.w - box.w - 16;
  const rawY = layout.y ?? 16;
  const x = clamp(rawX, 0, bounds.w - box.w);
  const y = clamp(rawY, 0, bounds.h - box.h);

  const onDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, input, a")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag.current = { id: e.pointerId, dx: e.clientX - x, dy: e.clientY - y };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const onDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const nx = clamp(e.clientX - d.dx, 0, bounds.w - box.w);
    const ny = clamp(e.clientY - d.dy, 0, bounds.h - box.h);
    layoutRef.current = { ...layoutRef.current, x: nx, y: ny };
    setLayoutState(layoutRef.current);
  };
  const onDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    setDragging(false);
    writeLayout(noteId, layoutRef.current);
  };
  const dragProps = {
    onPointerDown: onDragStart,
    onPointerMove: onDragMove,
    onPointerUp: onDragEnd,
    onPointerCancel: onDragEnd,
  };

  const label = title.trim() || "YouTube video";
  const time = `${formatTime(cur)} / ${formatTime(dur)}`;
  const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;

  return (
    // The layer ignores pointers, so the page underneath keeps taking pen strokes; only the window itself is interactive.
    <div ref={boundsRef} className="pointer-events-none absolute inset-0 z-20 overflow-hidden" data-testid="pip-layer">
      <div
        ref={winRef}
        data-testid="video-pip"
        data-mode={mini ? "mini" : "full"}
        role="group"
        aria-label="Video player"
        className={`pointer-events-auto absolute overflow-hidden bg-[#0A0A0A] shadow-[0_0_0_1px_#2A2A2A,0_18px_40px_#00000099] ${
          mini ? "rounded-[28px]" : "rounded-2xl"
        }`}
        style={{ left: x, top: y, width: w, visibility: bounds.w === 0 ? "hidden" : "visible" }}
      >
        {/* Full window title bar (drag handle) */}
        {!mini && (
          <div
            key="title"
            data-testid="pip-handle"
            {...dragProps}
            className={`flex h-10 items-center gap-0.5 border-b border-[#1A1A1A] pl-1 pr-1 ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
            style={{ touchAction: "none" }}
          >
            <span aria-hidden="true" className="flex w-6 shrink-0 justify-center text-[#6A6A6A]">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="9" cy="6" r="1.6" />
                <circle cx="15" cy="6" r="1.6" />
                <circle cx="9" cy="12" r="1.6" />
                <circle cx="15" cy="12" r="1.6" />
                <circle cx="9" cy="18" r="1.6" />
                <circle cx="15" cy="18" r="1.6" />
              </svg>
            </span>
            <span className="min-w-0 flex-1 truncate text-xs text-[#BDBDBD]">{label}</span>
            <div role="group" aria-label="Video size" className="flex shrink-0">
              {(["S", "M", "L"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={layout.size === s}
                  aria-label={`Size ${s}`}
                  onClick={() => setLayout({ size: s })}
                  className={`h-10 w-8 rounded-lg text-xs font-semibold ${
                    layout.size === s ? "bg-[#1C1C1C] text-[#A78BFA]" : "text-[#9A9A9A] hover:text-white"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            <button type="button" aria-label="Shrink to mini bar" title="Mini bar (audio keeps playing)" onClick={() => setLayout({ mini: true })} className={btn}>
              <Icon size={16}>
                <path d="M5 12h14" />
              </Icon>
            </button>
            <button type="button" aria-label="Close video" title="Close video" onClick={onClose} className={btn}>
              <Icon size={16} sw={2.2}>
                <path d="M7 7l10 10M17 7 7 17" />
              </Icon>
            </button>
          </div>
        )}

        {/* The iframe host stays mounted in every mode; in mini mode it is 1x1 and invisible, but not display:none, so audio keeps playing. */}
        <div
          key="host"
          data-testid="pip-video"
          className={mini ? "absolute left-0 top-0 size-px overflow-hidden opacity-0" : "relative w-full bg-black"}
          style={mini ? { pointerEvents: "none" } : { aspectRatio: "16 / 9" }}
          aria-hidden={mini}
        >
          <div ref={hostRef} className="absolute inset-0 [&_iframe]:size-full" />
          {!mini && !ready && !error && (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-[#9A9A9A]" role="status">
              Loading video…
            </div>
          )}
          {!mini && error && (
            <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0A0A0A] px-4 text-center">
              <p className="m-0 text-[13px] leading-[18px] text-[#F5A3A3]">{error}</p>
              <div className="flex gap-2">
                <a
                  href={watchUrl(videoId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-10 items-center rounded-lg bg-[#A78BFA] px-3 text-[13px] font-semibold text-[#0A0A0A]"
                >
                  Open on YouTube
                </a>
                <button
                  type="button"
                  onClick={() => setAttempt((n) => n + 1)}
                  className="flex h-10 items-center rounded-lg border border-[#2A2A2A] px-3 text-[13px] text-[#EDEDED] hover:bg-[#141414]"
                >
                  Try again
                </button>
              </div>
            </div>
          )}
        </div>

        {!mini && (
          <div key="controls">
            <div className="relative h-7 px-3">
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-3 top-1/2 h-1 -translate-y-1/2 rounded-full bg-[#333]">
                <span className="block h-full rounded-full bg-[#A78BFA]" style={{ width: `${pct}%` }} />
              </div>
              <input
                type="range"
                aria-label="Seek"
                data-testid="pip-seek"
                min={0}
                max={Math.max(1, Math.round(dur))}
                step={1}
                value={Math.min(Math.round(cur), Math.max(1, Math.round(dur)))}
                disabled={!ready}
                onPointerDown={() => {
                  scrubbing.current = true;
                }}
                onPointerUp={() => {
                  scrubbing.current = false;
                }}
                onPointerCancel={() => {
                  scrubbing.current = false;
                }}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setCur(v);
                  playerRef.current?.seekTo(v, true);
                }}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                style={{ touchAction: "none" }}
              />
            </div>
            <div className="flex items-center gap-0.5 px-1.5 pb-1.5">
              <button type="button" aria-label="Back 10 seconds" title="Back 10 seconds (←)" disabled={!ready} onClick={() => skip(-10)} className={btn}>
                <Icon>
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <path d="M3 3v5h5" />
                </Icon>
              </button>
              <button
                type="button"
                aria-label={playing ? "Pause" : "Play"}
                title="Play / pause (Space)"
                disabled={!ready}
                onClick={toggle}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#1F1F1F] text-white hover:bg-[#2A2A2A]"
              >
                {playing ? <PauseIcon /> : <PlayIcon />}
              </button>
              <button type="button" aria-label="Forward 10 seconds" title="Forward 10 seconds (→)" disabled={!ready} onClick={() => skip(10)} className={btn}>
                <Icon>
                  <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                  <path d="M21 3v5h-5" />
                </Icon>
              </button>
              <span data-testid="pip-time" className="px-2 text-xs tabular-nums text-[#CFCFCF]">
                {time}
              </span>
            </div>
          </div>
        )}

        {/* Mini bar */}
        {mini && (
          <div
            key="mini"
            data-testid="pip-mini"
            {...dragProps}
            className={`flex h-14 items-center gap-2 px-2 ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
            style={{ touchAction: "none" }}
          >
            <button
              type="button"
              aria-label={playing ? "Pause" : "Play"}
              disabled={!ready}
              onClick={toggle}
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#A78BFA] text-[#0A0A0A] disabled:opacity-60"
            >
              {playing ? <PauseIcon /> : <PlayIcon />}
            </button>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[13px] font-medium">{label}</span>
              <span className="truncate text-[11px] tabular-nums text-[#9A9A9A]">
                {error ? error : `${time} · audio keeps playing`}
              </span>
            </span>
            <button type="button" aria-label="Show video" title="Show video" onClick={() => setLayout({ mini: false })} className={`${btn} rounded-full`}>
              <Icon size={16}>
                <rect x="3" y="5" width="18" height="14" rx="3" />
              </Icon>
            </button>
            <button type="button" aria-label="Close video" title="Close video" onClick={onClose} className={`${btn} rounded-full`}>
              <Icon size={16} sw={2.2}>
                <path d="M7 7l10 10M17 7 7 17" />
              </Icon>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
