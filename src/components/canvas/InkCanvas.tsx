"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PAPERS, type PaperId, type PatternId } from "@/lib/paper";
import { PAGE_HEIGHT, PAGE_WIDTH, type InkPoint, type SmoothLevel, type Stroke } from "@/lib/ink/types";
import { drawBackground } from "@/lib/ink/pattern";
import { INK_TOKEN, drawStroke, drawStrokes } from "@/lib/ink/render";
import { eraseAreaAlong, hitStrokesAlong } from "@/lib/ink/erase";
import { getToolSettings, setPenActivity, getPenActivity, toolStyle } from "@/lib/tools/settings";
import { eraserRadius, resolveMode } from "@/lib/tools/stylus";
import { simplifyForLevel } from "@/lib/ink/simplify";
import type { Viewport } from "@/lib/ink/types";
import type { TapGesture } from "@/lib/tools/tapGestures";
import { ViewportCanvas } from "./ViewportCanvas";
import { useTapSurface } from "./useTapSurface";

export type CanvasTool = "pen" | "highlighter" | "eraser";
/** The movable-view canvas (ViewportCanvas) also has a lasso. */
export type ViewTool = CanvasTool | "lasso";

export interface InkCanvasProps {
  paper: PaperId;
  pattern: PatternId;
  strokes: Stroke[];
  onChange(strokes: Stroke[]): void;
  tool: CanvasTool;
  color?: string;
  size?: number;
  /** Palm rejection: when true, finger touches never draw (they scroll instead). */
  penOnly: boolean;
  /** Extra fields stamped on each new stroke when it starts (e.g. watch & write video time). */
  strokeMeta?: () => Partial<Pick<Stroke, "video_time_s">>;
  /**
   * Pass a viewport (or null for the default fit-width view) to get the movable view: two fingers pan, pinch
   * (no rotation); one finger pans when Pen only is on; wheel, Ctrl+wheel and keys + - 0 work too. The canvas
   * then fills its parent (give it a height). Without this prop the page keeps its normal scrolling layout.
   */
  viewport?: Viewport | null;
  onViewportChange?(v: Viewport): void;
  /** Ignored. The canvas no longer rotates; kept so older callers still compile. */
  allowRotate?: boolean;
  /** Zoom limits relative to fit-width (default 0.5 to 4). */
  minScale?: number;
  maxScale?: number;
  /** Ignore finger gestures. */
  locked?: boolean;
  /** Two-finger tap, three-finger tap or a finger double-tap (Pen only): undo / redo. */
  onTapGesture?(g: TapGesture): void;
}

type Mode = "pen" | "highlighter" | "eraser";

interface Active {
  pointerId: number;
  touch: boolean;
  pointerType: string;
  mode: Mode;
  t0: number;
  points: InkPoint[];
  // eraser
  working: Stroke[];
  changed: boolean;
  lastX: number;
  lastY: number;
  meta: Partial<Pick<Stroke, "video_time_s">>;
  color: string;
  size: number;
  smooth: SmoothLevel;
  radius: number;
  area: boolean;
}

interface Pan {
  pointerId: number;
  lastY: number;
  lastT: number;
  velocity: number;
}

const HIGHLIGHT_DEFAULT = "#FACC15";

function findScroller(el: HTMLElement | null): HTMLElement | null {
  let cur = el?.parentElement ?? null;
  while (cur) {
    const oy = getComputedStyle(cur).overflowY;
    if ((oy === "auto" || oy === "scroll") && cur.scrollHeight > cur.clientHeight) return cur;
    cur = cur.parentElement;
  }
  return null;
}

/** One page of ink. With the `viewport` prop it is a movable view; without it, a plain scrolling page. */
export function InkCanvas(props: InkCanvasProps) {
  if (props.viewport !== undefined) return <ViewInkCanvas {...props} />;
  return <ScrollInkCanvas {...props} />;
}

function ViewInkCanvas(props: InkCanvasProps) {
  const pages = useMemo(() => [props.strokes], [props.strokes]);
  return (
    <ViewportCanvas
      mode="pages"
      pages={pages}
      onChange={(_, s) => props.onChange(s)}
      paper={props.paper}
      pattern={props.pattern}
      tool={props.tool}
      color={props.color}
      size={props.size}
      penOnly={props.penOnly}
      strokeMeta={props.strokeMeta}
      viewport={props.viewport}
      onViewportChange={props.onViewportChange}
      minScale={props.minScale}
      maxScale={props.maxScale}
      locked={props.locked}
      onTapGesture={props.onTapGesture}
    />
  );
}

function ScrollInkCanvas(props: InkCanvasProps) {
  const { paper, pattern, strokes } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLCanvasElement>(null);
  const inkRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const [cssWidth, setCssWidth] = useState(0);
  const taps = useTapSurface(liveRef, { penOnly: props.penOnly, onGesture: props.onTapGesture });

  const propsRef = useRef(props);
  const activeRef = useRef<Active | null>(null);
  const panRef = useRef<Pan | null>(null);
  const rafRef = useRef(0);
  const momentumRef = useRef(0);
  /** The strokes array last drawn on the ink layer (lets us skip redundant redraws). */
  const drawnRef = useRef<Stroke[] | null>(null);

  useLayoutEffect(() => {
    propsRef.current = props;
  });

  const scale = cssWidth / PAGE_WIDTH;

  // Track the container width.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setCssWidth(Math.round(el.getBoundingClientRect().width)));
    ro.observe(el);
    setCssWidth(Math.round(el.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);

  const dpr = () => Math.min(2, typeof window === "undefined" ? 1 : window.devicePixelRatio || 1);

  const prepare = useCallback((canvas: HTMLCanvasElement | null): CanvasRenderingContext2D | null => {
    if (!canvas) return null;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const s = (canvas.width / PAGE_WIDTH);
    ctx.setTransform(s, 0, 0, s, 0, 0);
    return ctx;
  }, []);

  // Size the backing stores whenever the width changes (this clears them).
  useLayoutEffect(() => {
    if (cssWidth <= 0) return;
    const d = dpr();
    for (const c of [bgRef.current, inkRef.current, liveRef.current]) {
      if (!c) continue;
      c.width = Math.round(cssWidth * d);
      c.height = Math.round((cssWidth * d * PAGE_HEIGHT) / PAGE_WIDTH);
    }
    drawnRef.current = null;
  }, [cssWidth]);

  // Background.
  useEffect(() => {
    if (cssWidth <= 0) return;
    const ctx = prepare(bgRef.current);
    if (ctx) drawBackground(ctx, paper, pattern, PAGE_WIDTH, PAGE_HEIGHT);
  }, [cssWidth, paper, pattern, prepare]);

  const redrawInk = useCallback(
    (list: Stroke[]) => {
      const c = inkRef.current;
      const ctx = prepare(c);
      if (!c || !ctx) return;
      ctx.clearRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
      drawStrokes(ctx, list, { paper });
      drawnRef.current = list;
    },
    [prepare, paper],
  );

  // Committed ink.
  useEffect(() => {
    if (cssWidth <= 0) return;
    if (drawnRef.current === strokes) return;
    redrawInk(strokes);
  }, [cssWidth, strokes, redrawInk]);

  // Re-draw when paper changes (ink tokens and the highlighter blend depend on it).
  useEffect(() => {
    if (cssWidth > 0) redrawInk(propsRef.current.strokes);
  }, [paper, cssWidth, redrawInk]);

  const paintLive = useCallback(() => {
    rafRef.current = 0;
    const a = activeRef.current;
    const c = liveRef.current;
    const ctx = prepare(c);
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
    if (!a) return;
    const p = propsRef.current;
    if (a.mode === "eraser") {
      if (a.changed) redrawInk(a.working);
      ctx.save();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = PAPERS[p.paper].accent;
      ctx.fillStyle = PAPERS[p.paper].accent;
      ctx.globalAlpha = 0.15;
      ctx.beginPath();
      ctx.arc(a.lastX, a.lastY, a.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.8;
      ctx.stroke();
      ctx.restore();
      return;
    }
    drawStroke(
      ctx,
      {
        id: "live",
        tool: a.mode,
        color: a.color,
        size: a.size,
        smooth: a.smooth,
        points: a.points,
      },
      { paper: p.paper },
    );
  }, [prepare, redrawInk]);

  const schedule = useCallback(() => {
    if (!rafRef.current) rafRef.current = requestAnimationFrame(paintLive);
  }, [paintLive]);

  useEffect(
    () => () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      cancelAnimationFrame(momentumRef.current);
    },
    [],
  );

  const toPage = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = liveRef.current!.getBoundingClientRect();
    const k = PAGE_WIDTH / r.width;
    return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
  };

  const pressureOf = (e: PointerEvent | React.PointerEvent): number =>
    e.pointerType === "mouse" ? 0.5 : e.pressure > 0 ? e.pressure : 0.5;

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = propsRef.current;
    // A second finger makes this a tap or pinch, never a stroke: drop one a finger had begun.
    if (e.pointerType === "touch" && taps.fingers() > 1) {
      const a = activeRef.current;
      if (a?.touch) {
        activeRef.current = null;
        setPenActivity({ drawing: false });
        if (a.changed) redrawInk(p.strokes);
        schedule();
      }
      return;
    }
    if (activeRef.current) return; // another pointer is already drawing

    // Palm rejection applies to touch only. Fingers pan the page instead.
    if (e.pointerType === "touch" && p.penOnly) {
      cancelAnimationFrame(momentumRef.current);
      panRef.current = { pointerId: e.pointerId, lastY: e.clientY, lastT: e.timeStamp, velocity: 0 };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic pointer */
      }
      return;
    }
    if (e.pointerType === "mouse" && e.button !== 0 && !(e.buttons & 32)) return;

    e.preventDefault();
    const ts = getToolSettings();
    const { mode, byButton } = resolveMode({ pointerType: e.pointerType, button: e.button, buttons: e.buttons }, p.tool, ts);
    const own = byButton && mode !== p.tool ? toolStyle(mode, ts) : null;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointer */
    }
    const [x, y] = toPage(e);
    activeRef.current = {
      pointerId: e.pointerId,
      touch: e.pointerType === "touch",
      pointerType: e.pointerType,
      mode,
      t0: e.timeStamp,
      points: mode === "eraser" ? [] : [{ x, y, pressure: pressureOf(e), t: 0 }],
      working: p.strokes,
      changed: false,
      lastX: x,
      lastY: y,
      meta: mode === "eraser" ? {} : (p.strokeMeta?.() ?? {}),
      color: own ? own.color : strokeColor(mode, p),
      size: own ? own.width : strokeSize(mode, p),
      smooth: ts.smoothing,
      radius: eraserRadius(ts),
      area: ts.eraserMode === "area",
    };
    if (mode === "eraser") eraseTo(activeRef.current, x, y);
    setPenActivity({ drawing: true, strokes: getPenActivity().strokes + 1 });
    schedule();
  };

  const eraseTo = (a: Active, x: number, y: number) => {
    if (a.area) {
      const res = eraseAreaAlong(a.working, a.lastX, a.lastY, x, y, a.radius);
      if (res.changed) {
        a.working = res.strokes;
        a.changed = true;
      }
    } else {
      const ids = hitStrokesAlong(a.working, a.lastX, a.lastY, x, y, a.radius);
      if (ids.length) {
        const set = new Set(ids);
        a.working = a.working.filter((s) => !set.has(s.id));
        a.changed = true;
      }
    }
    a.lastX = x;
    a.lastY = y;
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pan = panRef.current;
    if (pan && pan.pointerId === e.pointerId) {
      const el = findScroller(wrapRef.current);
      const dy = pan.lastY - e.clientY;
      if (el) el.scrollTop += dy;
      const dt = Math.max(1, e.timeStamp - pan.lastT);
      pan.velocity = 0.8 * pan.velocity + 0.2 * (dy / dt);
      pan.lastY = e.clientY;
      pan.lastT = e.timeStamp;
      return;
    }
    const a = activeRef.current;
    if (!a || a.pointerId !== e.pointerId) return;
    const native = e.nativeEvent;
    const coalesced = typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [];
    const events: Array<PointerEvent | React.PointerEvent> = coalesced.length ? coalesced : [e];
    for (const ev of events) {
      const [x, y] = toPage(ev);
      if (a.mode === "eraser") {
        eraseTo(a, x, y);
      } else {
        a.points.push({ x, y, pressure: pressureOf(ev), t: Math.max(0, Math.round(ev.timeStamp - a.t0)) });
      }
    }
    schedule();
  };

  const finish = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pan = panRef.current;
    if (pan && pan.pointerId === e.pointerId) {
      panRef.current = null;
      const el = findScroller(wrapRef.current);
      let v = pan.velocity * 16; // px per frame
      const step = () => {
        if (!el || Math.abs(v) < 0.5) return;
        el.scrollTop += v;
        v *= 0.94;
        momentumRef.current = requestAnimationFrame(step);
      };
      momentumRef.current = requestAnimationFrame(step);
      return;
    }
    const a = activeRef.current;
    if (!a || a.pointerId !== e.pointerId) return;
    activeRef.current = null;
    setPenActivity({ drawing: false });
    const p = propsRef.current;
    if (a.mode === "eraser") {
      if (a.changed) {
        drawnRef.current = a.working;
        p.onChange(a.working);
      }
    } else if (a.points.length > 0) {
      const stroke: Stroke = {
        id: crypto.randomUUID(),
        tool: a.mode,
        color: a.color,
        size: a.size,
        smooth: a.smooth,
        points: simplifyForLevel(a.points, a.smooth),
        ...a.meta,
      };
      const ctx = prepare(inkRef.current);
      if (ctx) drawStroke(ctx, stroke, { paper: p.paper });
      const next = [...p.strokes, stroke];
      drawnRef.current = next;
      p.onChange(next);
    }
    const live = prepare(liveRef.current);
    live?.clearRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  return (
    <div
      ref={wrapRef}
      className="relative w-full select-none overflow-hidden"
      style={{ aspectRatio: `${PAGE_WIDTH} / ${PAGE_HEIGHT}` }}
    >
      <canvas ref={bgRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
      <canvas ref={inkRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
      <canvas
        ref={liveRef}
        role="img"
        aria-label="Writing area"
        data-testid="ink-live"
        data-scale={scale}
        className="absolute inset-0 h-full w-full"
        style={{ touchAction: "none", cursor: props.tool === "eraser" ? "cell" : "crosshair" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finish}
        onPointerCancel={finish}
        onContextMenu={(e) => e.preventDefault()}
      />
    </div>
  );
}

function strokeColor(mode: Mode, p: InkCanvasProps): string {
  if (p.color) return p.color;
  return mode === "highlighter" ? HIGHLIGHT_DEFAULT : INK_TOKEN;
}

function strokeSize(mode: Mode, p: InkCanvasProps): number {
  if (p.size) return p.size;
  return mode === "highlighter" ? 18 : 5;
}
