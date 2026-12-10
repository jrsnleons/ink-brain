"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { drawStroke, drawStrokes } from "@/lib/ink/render";
import { simplifyForLevel } from "@/lib/ink/simplify";
import { getToolSettings } from "@/lib/tools/settings";
import type { InkPoint, SmoothLevel, Stroke } from "@/lib/ink/types";
import { getSupabase } from "@/lib/supabase/client";
import { recognizeLine } from "@/lib/handwriting/recognize";
import { DUR, useExit } from "@/lib/motion";
import { markPenSeen, usePenSeen } from "./usePenSeen";

/** Pause after the last pen-up before the strokes are read. */
export const CONVERT_DELAY_MS = 1100;
const INK = "#EDEDED";
const INK_SIZE = 3;
const PHONE_MAX = 640;
const PEN_ACTIVE_MS = 1500;

type Status = "idle" | "reading" | "error" | "unauth";

/** What a field reports back after an insert: `trimmed` when the text was cut to the field's maxLength. */
export type InsertResult = { trimmed: boolean } | void;

export interface HandwritingStripProps {
  label: string;
  multiline: boolean;
  /** The wrapper around the field; the strip sits under it and taps on it do not count as outside. */
  anchor: HTMLElement | null;
  /** Insert recognised text at the caret. */
  onInsert(text: string): InsertResult;
  onSpace(): void;
  onBackspaceWord(): void;
  /** Close the strip and focus the field. */
  onKeyboard(): void;
  onClose(): void;
}

interface Place {
  phone: boolean;
  left: number;
  width: number;
  top?: number;
  bottom?: number;
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const BTN =
  "inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 text-sm text-[#EDEDED] hover:bg-[#161616] active:bg-[#161616] disabled:opacity-40";

export function HandwritingStrip(props: HandwritingStripProps) {
  const { label, multiline, anchor } = props;
  const penSeen = usePenSeen();
  const panelRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef(props);
  const penSeenRef = useRef(penSeen);
  useLayoutEffect(() => {
    propsRef.current = props;
    penSeenRef.current = penSeen;
  });

  // Closing plays a short exit animation, then the parent unmounts the strip.
  const { closing, exit } = useExit(DUR.fast);
  const closeRef = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    closeRef.current = () => exit(() => propsRef.current.onClose());
  });

  const [place, setPlace] = useState<Place | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [status, setStatus] = useState<Status>("idle");
  const [announce, setAnnounce] = useState("");
  const [notice, setNotice] = useState("");
  const [size, setSize] = useState({ w: 0, h: 0 });

  const strokesRef = useRef<Stroke[]>([]);
  const convertingRef = useRef<Set<string>>(new Set());
  const activeRef = useRef<{ pointerId: number; t0: number; points: InkPoint[]; smooth: SmoothLevel } | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const rafRef = useRef(0);
  const lastPenRef = useRef(0);
  const mountedRef = useRef(true);
  const convertRef = useRef<() => Promise<boolean>>(async () => true);
  const statusRef = useRef<Status>("idle");

  const height = multiline ? 176 : 112;
  const lines = multiline ? [56, 104, 152] : [80];

  const commit = useCallback((next: Stroke[]) => {
    strokesRef.current = next;
    setStrokes(next);
  }, []);
  const setStat = useCallback((s: Status) => {
    statusRef.current = s;
    setStatus(s);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      window.clearTimeout(timerRef.current);
      cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Placement: under the field, above it when there is no room, or a bottom sheet on narrow screens.
  useLayoutEffect(() => {
    const compute = () => {
      const vw = window.innerWidth;
      if (vw < PHONE_MAX || !anchor) {
        setPlace({ phone: true, left: 0, width: vw, bottom: 0 });
        return;
      }
      const r = anchor.getBoundingClientRect();
      const width = Math.min(Math.max(r.width, 640), vw - 16);
      const left = Math.max(8, Math.min(r.left, vw - width - 8));
      const need = height + 120;
      if (window.innerHeight - r.bottom >= need || r.top < need) setPlace({ phone: false, left, width, top: r.bottom + 6 });
      else setPlace({ phone: false, left, width, bottom: window.innerHeight - r.top + 6 });
    };
    compute();
    window.addEventListener("resize", compute);
    window.addEventListener("scroll", compute, true);
    return () => {
      window.removeEventListener("resize", compute);
      window.removeEventListener("scroll", compute, true);
    };
  }, [anchor, height]);

  // Bottom-sheet mode: keep the field being written into visible above the strip. Scroll its
  // scroll container first; if that is not enough, lift the enclosing dialog and put it back on close.
  const isPhone = !!place?.phone;
  useLayoutEffect(() => {
    if (!isPhone || !anchor || !panelRef.current) return;
    const sheetTop = () => window.innerHeight - (panelRef.current?.offsetHeight ?? 0) - 8;
    let over = anchor.getBoundingClientRect().bottom - sheetTop();
    if (over <= 0) return;
    for (let n = anchor.parentElement; n && over > 0; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight) {
        const before = n.scrollTop;
        n.scrollBy(0, over);
        over -= n.scrollTop - before;
      }
    }
    const dialog = anchor.closest<HTMLElement>('[role="dialog"]');
    if (over <= 0 || !dialog) return;
    const prev = dialog.style.transform;
    const room = Math.max(0, dialog.getBoundingClientRect().top - 8);
    dialog.style.setProperty("transform", `translateY(${-Math.min(over, room)}px)`);
    return () => {
      dialog.style.setProperty("transform", prev);
    };
  }, [isPhone, anchor]);

  // Canvas backing store follows the writing area.
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const measure = () => setSize({ w: Math.round(el.clientWidth), h: Math.round(el.clientHeight) });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [place]);

  const dpr = () => Math.min(2, window.devicePixelRatio || 1);

  const paint = useCallback(() => {
    rafRef.current = 0;
    const c = canvasRef.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const d = dpr();
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    drawStrokes(ctx, strokesRef.current, { paper: "black" });
    const a = activeRef.current;
    if (a) drawStroke(ctx, { id: "live", tool: "pen", color: INK, size: INK_SIZE, smooth: a.smooth, points: a.points }, { paper: "black" });
  }, []);
  const schedule = useCallback(() => {
    if (!rafRef.current) rafRef.current = requestAnimationFrame(paint);
  }, [paint]);

  useLayoutEffect(() => {
    const c = canvasRef.current;
    if (!c || size.w <= 0) return;
    const d = dpr();
    c.width = Math.round(size.w * d);
    c.height = Math.round(size.h * d);
    paint();
  }, [size, paint]);
  useEffect(() => {
    paint();
  }, [strokes, paint]);

  // Convert the written strokes; strokes written meanwhile stay for the next round.
  const convert = useCallback(async (): Promise<boolean> => {
    window.clearTimeout(timerRef.current);
    if (convertingRef.current.size > 0) return false;
    const snapshot = strokesRef.current.filter((s) => s.points.length > 0);
    if (snapshot.length === 0) return true;
    convertingRef.current = new Set(snapshot.map((s) => s.id));
    setStat("reading");
    let ok = false;
    try {
      const text = await recognizeLine(snapshot, { multiline: propsRef.current.multiline });
      if (!mountedRef.current) return false;
      if (!text.trim()) {
        setStat("error");
      } else {
        const res = propsRef.current.onInsert(text);
        setNotice(res && res.trimmed ? "Too long — trimmed" : "");
        setAnnounce(res && res.trimmed ? `Inserted ${text}, trimmed to fit` : `Inserted ${text}`);
        const done = convertingRef.current;
        commit(strokesRef.current.filter((s) => !done.has(s.id)));
        setStat("idle");
        ok = true;
      }
    } catch (e) {
      if (!mountedRef.current) return false;
      setStat((e as { code?: string } | null)?.code === "unauthorized" ? "unauth" : "error");
    } finally {
      convertingRef.current = new Set();
    }
    if (ok && mountedRef.current && strokesRef.current.length > 0 && !activeRef.current) {
      timerRef.current = window.setTimeout(() => void convertRef.current(), CONVERT_DELAY_MS);
    }
    return ok;
  }, [commit, setStat]);
  useLayoutEffect(() => {
    convertRef.current = convert;
  });

  const armTimer = useCallback(() => {
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => void convertRef.current(), CONVERT_DELAY_MS);
  }, []);

  // Pointer handling: pen and mouse draw; touch draws only while no pen has been seen, and never mid-pen-stroke.
  const point = (e: { clientX: number; clientY: number; pressure: number; pointerType: string; timeStamp: number }, t0: number): InkPoint => {
    const r = canvasRef.current!.getBoundingClientRect();
    return {
      x: e.clientX - r.left,
      y: e.clientY - r.top,
      pressure: e.pointerType === "mouse" ? 0.5 : e.pressure > 0 ? e.pressure : 0.5,
      t: Math.max(0, Math.round(e.timeStamp - t0)),
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setNotice("");
    if (e.pointerType === "pen") {
      markPenSeen();
      lastPenRef.current = Date.now();
    }
    if (activeRef.current) return;
    if (e.pointerType === "touch" && (penSeenRef.current || Date.now() - lastPenRef.current < PEN_ACTIVE_MS)) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointer */
    }
    window.clearTimeout(timerRef.current);
    if (statusRef.current === "error" || statusRef.current === "unauth") setStat("idle");
    activeRef.current = { pointerId: e.pointerId, t0: e.timeStamp, points: [point(e, e.timeStamp)], smooth: getToolSettings().smoothing };
    schedule();
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "pen") lastPenRef.current = Date.now();
    const a = activeRef.current;
    if (!a || a.pointerId !== e.pointerId) return;
    const native = e.nativeEvent;
    const co = typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [];
    for (const ev of co.length ? co : [native]) a.points.push(point(ev, a.t0));
    schedule();
  };
  const finish = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "pen") lastPenRef.current = Date.now();
    const a = activeRef.current;
    if (!a || a.pointerId !== e.pointerId) return;
    activeRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (a.points.length > 0) {
      commit([
        ...strokesRef.current,
        { id: crypto.randomUUID(), tool: "pen", color: INK, size: INK_SIZE, smooth: a.smooth, points: simplifyForLevel(a.points, a.smooth) },
      ]);
      armTimer();
    }
  };

  const undo = () => {
    const list = strokesRef.current;
    for (let i = list.length - 1; i >= 0; i--) {
      if (!convertingRef.current.has(list[i].id)) {
        commit([...list.slice(0, i), ...list.slice(i + 1)]);
        break;
      }
    }
    if (strokesRef.current.length === 0) window.clearTimeout(timerRef.current);
    if (statusRef.current !== "reading") setStat("idle");
  };
  const clear = () => {
    commit(strokesRef.current.filter((s) => convertingRef.current.has(s.id)));
    window.clearTimeout(timerRef.current);
    if (statusRef.current !== "reading") setStat("idle");
  };
  const done = async () => {
    if (strokesRef.current.length > 0 && statusRef.current !== "unauth") {
      // After a failed conversion Done discards the ink and closes, instead of doing nothing (K-6).
      if (statusRef.current === "error") {
        closeRef.current();
        return;
      }
      if (!(await convert())) return;
    }
    closeRef.current();
  };

  // Escape closes; a finger or mouse outside closes unless a pen is in use or ink is pending.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (t && (panelRef.current?.contains(t) || anchor?.contains(t))) return;
      if (e.pointerType === "pen") {
        lastPenRef.current = Date.now();
        closeRef.current();
        return;
      }
      const penBusy = Date.now() - lastPenRef.current < PEN_ACTIVE_MS || !!activeRef.current;
      const pending = strokesRef.current.length > 0 || convertingRef.current.size > 0;
      if (e.pointerType === "touch" && (penBusy || pending)) return;
      // A mouse click outside converts what is written first instead of throwing it away (H-3).
      if (pending && statusRef.current !== "unauth" && statusRef.current !== "error") {
        if (statusRef.current !== "reading") void convertRef.current().finally(() => closeRef.current());
        return;
      }
      closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, [anchor]);

  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
  }, []);

  if (typeof document === "undefined") return null;

  // Device-only install (no Supabase): there is no sign-in to offer. Configured but signed out: link to the unlock screen.
  const noSync = !getSupabase();
  const NO_SYNC = "Handwriting to text needs sync to be set up";
  const unlock = status === "unauth" && !noSync;
  const msg =
    status === "reading"
      ? "Reading…"
      : status === "unauth"
        ? noSync
          ? NO_SYNC
          : "Unlock Inkbrain to write into text boxes"
        : status === "error"
          ? "Couldn't read that. Try again or use the keyboard."
          : notice || (noSync ? NO_SYNC : strokes.length === 0 ? "Write here with the pen" : "");

  const style: React.CSSProperties = place?.phone
    ? { left: 0, right: 0, bottom: 0 }
    : { left: place?.left, width: place?.width, top: place?.top, bottom: place?.bottom };

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-label={`Handwriting for ${label}`}
      tabIndex={-1}
      data-testid="hw-strip"
      data-phone={place?.phone ? "1" : "0"}
      data-closing={closing ? "" : undefined}
      className={`${place?.phone ? "m-modal-up" : "m-dialog"} fixed z-[100] border border-[#262626] bg-[#000] p-2 text-[#EDEDED] shadow-[0_8px_32px_rgba(0,0,0,0.8)] outline-none ${
        place?.phone ? "rounded-t-2xl border-b-0 pb-[max(8px,env(safe-area-inset-bottom))]" : "rounded-xl"
      }`}
      style={{ ...style, visibility: place ? "visible" : "hidden" }}
    >
      <div
        ref={areaRef}
        className="relative w-full select-none overflow-hidden rounded-lg border border-[#1A1A1A] bg-[#0D0D0D]"
        style={{ height }}
      >
        {lines.map((y) => (
          <div key={y} aria-hidden="true" className="pointer-events-none absolute inset-x-3 h-px bg-[#262626]" style={{ top: y }} />
        ))}
        <canvas
          ref={canvasRef}
          data-testid="hw-canvas"
          aria-label="Handwriting area"
          className="absolute inset-0 h-full w-full"
          style={{ touchAction: "none", cursor: "crosshair" }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finish}
          onPointerCancel={finish}
          onContextMenu={(e) => e.preventDefault()}
        />
        {msg && (
          <div
            data-testid="hw-status"
            className={`pointer-events-none absolute bottom-1.5 left-3 max-w-[calc(100%-24px)] text-xs ${
              status === "error" || status === "unauth" || (noSync && !notice && status === "idle")
                ? "text-[#F87171]"
                : status === "reading"
                  ? "text-[#A78BFA]"
                  : notice
                    ? "text-[#F2C46B]"
                    : "text-[#9A9A9A]"
            }`}
          >
            {msg}
            {unlock && (
              <>
                {" "}
                <a href="/sign-in/" className="pointer-events-auto underline">
                  Unlock
                </a>
              </>
            )}
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className={BTN} onClick={undo} disabled={strokes.length === 0} aria-label="Undo stroke">
          <Icon d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3" />
          <span className="hidden sm:inline">Undo</span>
        </button>
        <button type="button" className={BTN} onClick={clear} disabled={strokes.length === 0} aria-label="Clear writing">
          <Icon d="M6 6l12 12M18 6L6 18" />
          <span className="hidden sm:inline">Clear</span>
        </button>
        <button type="button" className={BTN} onClick={props.onSpace} aria-label="Space">
          <Icon d="M4 12v3h16v-3" />
          <span className="hidden sm:inline">Space</span>
        </button>
        <button type="button" className={BTN} onClick={props.onBackspaceWord} aria-label="Backspace: delete last word">
          <Icon d="M21 5H9l-6 7 6 7h12V5zM17 9l-6 6M11 9l6 6" />
          <span className="hidden sm:inline">Backspace</span>
        </button>
        <span className="flex-1" />
        {status === "error" && (
          <button type="button" className={BTN} onClick={() => void convert()}>
            Try again
          </button>
        )}
        <button type="button" className={BTN} onClick={props.onKeyboard} aria-label="Use keyboard">
          <Icon d="M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8" />
          <span className="hidden sm:inline">Keyboard</span>
        </button>
        <button
          type="button"
          className={`${BTN} !border-[#A78BFA] !bg-[#A78BFA] font-medium !text-[#0A0A0A] hover:!bg-[#B79EFB]`}
          onClick={() => void done()}
        >
          Done
        </button>
      </div>
      <div aria-live="polite" className="sr-only">
        {announce}
      </div>
    </div>,
    document.body,
  );
}
