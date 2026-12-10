"use client";

// One growing page of ink inside the devotional booklet. Same drawing, palm-rejection and erasing behaviour as the
// scrolling InkCanvas, but the page height is a prop (the shared InkCanvas is fixed at 1000 x 1414 units).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PAPERS, type PaperId, type PatternId } from "@/lib/paper";
import { PAGE_WIDTH, type InkPoint, type SmoothLevel, type Stroke } from "@/lib/ink/types";
import { drawBackground } from "@/lib/ink/pattern";
import { INK_TOKEN, drawStroke, drawStrokes } from "@/lib/ink/render";
import { eraseAreaAlong, hitStrokesAlong } from "@/lib/ink/erase";
import { getPenActivity, getToolSettings, setPenActivity, toolStyle } from "@/lib/tools/settings";
import { eraserRadius, resolveMode } from "@/lib/tools/stylus";
import { simplifyForLevel } from "@/lib/ink/simplify";
import type { CanvasTool } from "@/components/canvas/InkCanvas";
import { useTapSurface } from "@/components/canvas/useTapSurface";
import type { TapGesture } from "@/lib/tools/tapGestures";

export interface DevoInkProps {
  paper: PaperId;
  pattern: PatternId;
  strokes: Stroke[];
  /** Page height in page units (the width is always 1000). */
  height: number;
  onChange(strokes: Stroke[]): void;
  tool: CanvasTool;
  color?: string;
  size?: number;
  /** Palm rejection: when true, finger touches never draw (they scroll the booklet). */
  penOnly: boolean;
  testId?: string;
  label: string;
  /** Two-finger tap, three-finger tap or a finger double-tap (Pen only): undo / redo. */
  onTapGesture?(g: TapGesture): void;
}

type Mode = "pen" | "highlighter" | "eraser";

interface Active {
  pointerId: number;
  touch: boolean;
  mode: Mode;
  t0: number;
  points: InkPoint[];
  working: Stroke[];
  changed: boolean;
  /** Eraser circle radius (page units) and whether it cuts strokes (area) or removes them whole. */
  radius: number;
  area: boolean;
  /** Colour and width for this stroke (a stylus button can pick another tool's settings). */
  color: string;
  size: number;
  lastX: number;
  lastY: number;
  smooth: SmoothLevel;
}

interface Pan {
  pointerId: number;
  lastY: number;
  lastT: number;
  velocity: number;
}

const HIGHLIGHT_DEFAULT = "#FACC15";
/** Keep each backing canvas under this many device pixels (tall pages on a tablet webview). */
const MAX_PIXELS = 20_000_000;

function findScroller(el: HTMLElement | null): HTMLElement | null {
  let cur = el?.parentElement ?? null;
  while (cur) {
    const oy = getComputedStyle(cur).overflowY;
    if ((oy === "auto" || oy === "scroll") && cur.scrollHeight > cur.clientHeight) return cur;
    cur = cur.parentElement;
  }
  return null;
}

function strokeColor(mode: Mode, p: DevoInkProps): string {
  if (p.color) return p.color;
  return mode === "highlighter" ? HIGHLIGHT_DEFAULT : INK_TOKEN;
}

function strokeSize(mode: Mode, p: DevoInkProps): number {
  if (p.size) return p.size;
  return mode === "highlighter" ? 18 : 5;
}

export function DevoInk(props: DevoInkProps) {
  const { paper, pattern, strokes, height } = props;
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
  const drawnRef = useRef<Stroke[] | null>(null);

  useLayoutEffect(() => {
    propsRef.current = props;
  });

  const scale = cssWidth / PAGE_WIDTH;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setCssWidth(Math.round(el.getBoundingClientRect().width)));
    ro.observe(el);
    setCssWidth(Math.round(el.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);

  const dpr = useCallback(() => {
    const d = Math.min(2, typeof window === "undefined" ? 1 : window.devicePixelRatio || 1);
    const cssArea = cssWidth * ((cssWidth * height) / PAGE_WIDTH);
    if (cssArea <= 0) return d;
    return Math.max(1, Math.min(d, Math.sqrt(MAX_PIXELS / cssArea)));
  }, [cssWidth, height]);

  const prepare = useCallback((canvas: HTMLCanvasElement | null): CanvasRenderingContext2D | null => {
    if (!canvas) return null;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const s = canvas.width / PAGE_WIDTH;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    return ctx;
  }, []);

  // Size the backing stores whenever the width or the page height changes (this clears them).
  useLayoutEffect(() => {
    if (cssWidth <= 0) return;
    const d = dpr();
    for (const c of [bgRef.current, inkRef.current, liveRef.current]) {
      if (!c) continue;
      c.width = Math.round(cssWidth * d);
      c.height = Math.round((cssWidth * d * height) / PAGE_WIDTH);
    }
    drawnRef.current = null;
  }, [cssWidth, height, dpr]);

  useEffect(() => {
    if (cssWidth <= 0) return;
    const ctx = prepare(bgRef.current);
    if (ctx) drawBackground(ctx, paper, pattern, PAGE_WIDTH, height);
  }, [cssWidth, paper, pattern, height, prepare]);

  const redrawInk = useCallback(
    (list: Stroke[]) => {
      const c = inkRef.current;
      const ctx = prepare(c);
      if (!c || !ctx) return;
      ctx.clearRect(0, 0, PAGE_WIDTH, propsRef.current.height);
      drawStrokes(ctx, list, { paper });
      drawnRef.current = list;
    },
    [prepare, paper],
  );

  useEffect(() => {
    if (cssWidth <= 0) return;
    if (drawnRef.current === strokes) return;
    redrawInk(strokes);
  }, [cssWidth, height, strokes, redrawInk]);

  useEffect(() => {
    if (cssWidth > 0) redrawInk(propsRef.current.strokes);
  }, [paper, cssWidth, redrawInk]);

  const paintLive = useCallback(() => {
    rafRef.current = 0;
    const a = activeRef.current;
    const c = liveRef.current;
    const ctx = prepare(c);
    if (!c || !ctx) return;
    const p = propsRef.current;
    ctx.clearRect(0, 0, PAGE_WIDTH, p.height);
    if (!a) return;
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
      { id: "live", tool: a.mode, color: a.color, size: a.size, smooth: a.smooth, points: a.points },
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
    if (activeRef.current) return;

    // Palm rejection applies to touch only. A finger scrolls the booklet instead.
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
    // The selected tool supplies colour and width; a stylus button that picks another tool uses that tool's own settings.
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
      mode,
      t0: e.timeStamp,
      points: mode === "eraser" ? [] : [{ x, y, pressure: pressureOf(e), t: 0 }],
      working: p.strokes,
      changed: false,
      radius: eraserRadius(ts),
      area: ts.eraserMode === "area",
      color: own ? own.color : strokeColor(mode, p),
      size: own ? own.width : strokeSize(mode, p),
      lastX: x,
      lastY: y,
      smooth: getToolSettings().smoothing,
    };
    if (mode === "eraser") eraseTo(activeRef.current, x, y);
    setPenActivity({ drawing: true, strokes: getPenActivity().strokes + 1 });
    schedule();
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
      if (a.mode === "eraser") eraseTo(a, x, y);
      else a.points.push({ x, y, pressure: pressureOf(ev), t: Math.max(0, Math.round(ev.timeStamp - a.t0)) });
    }
    schedule();
  };

  const finish = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pan = panRef.current;
    if (pan && pan.pointerId === e.pointerId) {
      panRef.current = null;
      const el = findScroller(wrapRef.current);
      let v = pan.velocity * 16;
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
      };
      const ctx = prepare(inkRef.current);
      if (ctx) drawStroke(ctx, stroke, { paper: p.paper });
      const next = [...p.strokes, stroke];
      drawnRef.current = next;
      p.onChange(next);
    }
    const live = prepare(liveRef.current);
    live?.clearRect(0, 0, PAGE_WIDTH, p.height);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  return (
    <div ref={wrapRef} className="relative w-full select-none overflow-hidden" style={{ aspectRatio: `${PAGE_WIDTH} / ${height}` }}>
      <canvas ref={bgRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
      <canvas ref={inkRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
      <canvas
        ref={liveRef}
        role="img"
        aria-label={props.label}
        data-testid={props.testId ?? "ink-live"}
        data-scale={scale}
        data-height={height}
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
