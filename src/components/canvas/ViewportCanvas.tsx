"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { PaperId, PatternId } from "@/lib/paper";
import { PAGE_WIDTH, type Stroke, type Viewport } from "@/lib/ink/types";
import { PAGE_GAP, pageHeightAt, pageTops } from "@/lib/viewport/layout";
import {
  ViewEngine,
  type CanvasTool,
  type EngineConfig,
  type HudInfo,
  type SelectionInfo,
  type ViewApi,
  type ViewMode,
} from "./viewEngine";
import { LassoBar } from "./LassoBar";
import type { TapGesture } from "@/lib/tools/tapGestures";

export type { HudInfo, ViewApi, ViewMode } from "./viewEngine";

export interface ViewportCanvasProps {
  /** "pages": a column of fixed-size pages. "freeform": one endless page. */
  mode: ViewMode;
  /** Strokes per page, in page units. Freeform uses only page 0. */
  pages: Stroke[][];
  /** Page heights in page units (default PAGE_HEIGHT each). A long journal entry is a single tall page. */
  pageHeights?: number[];
  onChange(pageIndex: number, strokes: Stroke[]): void;
  paper: PaperId;
  pattern: PatternId;
  tool: CanvasTool;
  color?: string;
  size?: number;
  /** Palm rejection: when true, finger touches never draw (they pan and zoom instead). */
  penOnly: boolean;
  strokeMeta?: () => Partial<Pick<Stroke, "video_time_s">>;
  /** Display-only view. For pages, scale 1 is fit-width; for freeform it is 1 screen px per page unit. */
  viewport?: Viewport | null;
  /** Called a moment after the view stops moving (use it to persist). */
  onViewportChange?(v: Viewport): void;
  /** Ignored. The canvas no longer rotates; kept so older callers still compile. */
  allowRotate?: boolean;
  /** Ignore finger gestures (pan, pinch, twist). Pen, mouse wheel and keys still work. */
  locked?: boolean;
  minScale?: number;
  maxScale?: number;
  /** Widest the fitted page gets on screen, in px. */
  maxPageWidth?: number;
  /** "Page N" labels between pages (journal). */
  pageLabels?: boolean;
  /** DOM laid over page i in page units; it follows the view. Percent positions of the page work. `hud` is the latest (throttled) view, for culling. */
  renderPageOverlay?(i: number, hud: HudInfo | null): ReactNode;
  onActivePage?(i: number): void;
  /** Controls drawn over the canvas (not part of the transformed layer). */
  hud?(info: HudInfo): ReactNode;
  onApi?(api: ViewApi | null): void;
  /** Two fingers tapped (undo), three fingers tapped (redo), or a finger double-tapped with Pen only on (undo). */
  onTapGesture?(g: TapGesture): void;
}

function buildConfig(
  p: ViewportCanvasProps,
  hud: (h: HudInfo) => void,
  sel: (s: SelectionInfo | null) => void,
  latest: { current: ViewportCanvasProps }): EngineConfig {
  return {
    mode: p.mode,
    paper: p.paper,
    pattern: p.pattern,
    pages: p.pages,
    pageHeights: p.pageHeights,
    tool: p.tool,
    color: p.color,
    size: p.size,
    penOnly: p.penOnly,
    locked: !!p.locked,
    minScale: p.minScale,
    maxScale: p.maxScale,
    maxPageWidth: p.maxPageWidth,
    strokeMeta: p.strokeMeta ? () => latest.current.strokeMeta?.() ?? {} : undefined,
    onChange: (i, s) => latest.current.onChange(i, s),
    onViewportChange: (v) => latest.current.onViewportChange?.(v),
    onActivePage: (i) => latest.current.onActivePage?.(i),
    onTapGesture: (g) => latest.current.onTapGesture?.(g),
    onHud: hud,
    onSelection: sel,
  };
}

/**
 * Pen canvas with a movable view: pan and pinch-zoom with two fingers, one-finger pan when
 * Pen only is on, wheel / Ctrl+wheel on a mouse, keys + - 0. No rotation. Strokes are always stored in page units.
 */
export function ViewportCanvas(props: ViewportCanvasProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLCanvasElement>(null);
  const inkRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ViewEngine | null>(null);
  const propsRef = useRef(props);
  const [hud, setHud] = useState<HudInfo | null>(null);
  const onHud = useCallback((h: HudInfo) => setHud(h), []);
  const [selection, setSelection] = useState<SelectionInfo | null>(null);
  const [api, setApi] = useState<ViewApi | null>(null);
  const onSel = useCallback((s: SelectionInfo | null) => setSelection(s), []);

  useLayoutEffect(() => {
    propsRef.current = props;
    engineRef.current?.setConfig(buildConfig(props, onHud, onSel, propsRef));
  });

  useEffect(() => {
    const surface = surfaceRef.current;
    const bg = bgRef.current;
    const ink = inkRef.current;
    const live = liveRef.current;
    const world = worldRef.current;
    if (!surface || !bg || !ink || !live || !world) return;
    const engine = new ViewEngine({ surface, bg, ink, live, world }, buildConfig(propsRef.current, onHud, onSel, propsRef));
    engineRef.current = engine;
    engine.setViewportProp(propsRef.current.viewport);
    const measure = () => {
      const r = surface.getBoundingClientRect();
      engine.resize(Math.round(r.width), Math.round(r.height));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(surface);
    measure();
    propsRef.current.onApi?.(engine.api);
    setApi(engine.api);
    return () => {
      ro.disconnect();
      engine.destroy();
      engineRef.current = null;
      propsRef.current.onApi?.(null);
    };
  }, [onHud, onSel]);

  const { viewport } = props;
  useEffect(() => {
    engineRef.current?.setViewportProp(viewport);
  }, [viewport]);

  const mode = props.mode;
  const tops = pageTops(props.pageHeights, props.pages.length);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <div
        ref={surfaceRef}
        role="application"
        aria-label="Writing area. Plus and minus zoom, zero fits the width."
        aria-keyshortcuts="+ - 0"
        data-testid="ink-live"
        tabIndex={0}
        className="absolute inset-0 select-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#A78BFA]"
        style={{ touchAction: "none", cursor: props.tool === "eraser" ? "cell" : "crosshair" }}
      >
        <canvas ref={bgRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />
        <canvas ref={inkRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />
        <canvas ref={liveRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />
        <div
          ref={worldRef}
          className="pointer-events-none absolute left-0 top-0 h-0 w-0"
          style={{ transformOrigin: "0 0" }}
        >
          {props.pages.map((_, i) => (
            <div key={i}>
              {props.pageLabels && mode === "pages" && i > 0 && (
                <div
                  role="separator"
                  aria-label={`Page ${i + 1}`}
                  className="absolute flex items-center justify-center gap-3 text-[#9A9A9A]"
                  style={{ left: 0, top: tops[i] - PAGE_GAP, width: PAGE_WIDTH, height: PAGE_GAP, fontSize: 15 }}
                >
                  Page {i + 1}
                </div>
              )}
              <div
                className="absolute"
                data-testid={`page-${i}`}
                data-page-index={i}
                style={{
                  left: 0,
                  top: mode === "pages" ? tops[i] : 0,
                  width: PAGE_WIDTH,
                  height: pageHeightAt(props.pageHeights, i),
                  containerType: "inline-size",
                }}
              >
                {props.renderPageOverlay?.(i, hud)}
              </div>
            </div>
          ))}
        </div>
      </div>
      {selection && api && props.tool === "lasso" ? <LassoBar info={selection} api={api} paper={props.paper} /> : null}
      {hud && props.hud ? <div className="pointer-events-none absolute inset-0">{props.hud(hud)}</div> : null}
    </div>
  );
}
