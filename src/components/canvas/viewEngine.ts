// The drawing and viewing engine behind ViewportCanvas.
//
// Everything is drawn straight into viewport-sized canvases with the page-to-screen transform, so ink stays
// crisp at any zoom. Strokes are kept in page units (per page); the viewport only changes how they
// are shown. Pointer positions are mapped back with the inverse transform, so the pen lands under the nib.
import type { PaperId, PatternId } from "@/lib/paper";
import { PAPERS, effectivePattern } from "@/lib/paper";
import { drawBackground } from "@/lib/ink/pattern";
import { boundsIntersect, drawStrokeCached, strokeBounds, strokesBounds, type Bounds } from "@/lib/ink/cache";
import { INK_TOKEN, drawStroke } from "@/lib/ink/render";
import { hitStrokesAlong, eraseAreaAlong } from "@/lib/ink/erase";
import { cloneStrokes, deleteStrokes, recolorStrokes, selectStrokesInLasso, selectionBounds, translateStrokes } from "@/lib/ink/lasso";
import { getToolSettings, getPenActivity, setPenActivity, toolStyle } from "@/lib/tools/settings";
import { eraserRadius, resolveMode } from "@/lib/tools/stylus";
import { TapRecognizer, type TapGesture } from "@/lib/tools/tapGestures";
import { simplifyForLevel } from "@/lib/ink/simplify";
import { PAGE_HEIGHT, PAGE_WIDTH, type InkPoint, type SmoothLevel, type Stroke, type Viewport } from "@/lib/ink/types";
import { drawInfiniteBackground } from "@/lib/viewport/background";
import { columnHeight, pageHeightAt, pageIndexAtY, pageTops, sameHeights } from "@/lib/viewport/layout";
import {
  FREEFORM_SCALE_RANGE,
  PAGE_SCALE_RANGE,
  clamp,
  fitRect,
  fitWidth,
  pageMatrix,
  pageToScreen,
  panByScreen,
  sameViewport,
  screenToPage,
  solveGesture,
  viewBounds,
  viewCorners,
  zoomAt,
  type Pair,
  type Size,
} from "@/lib/viewport/transform";

export type CanvasTool = "pen" | "highlighter" | "eraser" | "lasso";
export type ViewMode = "pages" | "freeform";

export { PAGE_GAP } from "@/lib/viewport/layout";
const SIDE_MARGIN = 12;
const SETTLE_MS = 200;
const HUD_MS = 90;
const HIGHLIGHT_DEFAULT = "#FACC15";

export interface ViewApi {
  zoomBy(factor: number): void;
  /** Pages: fit width at the current page. Freeform: show everything. */
  reset(): void;
  /** Show everything that is written (freeform). */
  fitAll(): void;
  /** Move the view so that page point (x, y) is at the centre. */
  centerOn(x: number, y: number): void;
  /** Pages: bring page i to the top of the view (fit width, no rotation). */
  goToPage(i: number): void;
  setViewport(v: Viewport, animate?: boolean): void;
  getViewport(): Viewport | null;
  /** Lasso selection actions (no-ops without a selection). */
  deleteSelection(): void;
  recolorSelection(color: string): void;
  copySelection(): void;
  /** Paste the copied strokes (offset a little) and select them. Returns false when nothing was copied. */
  paste(): boolean;
  clearSelection(): void;
  hasClipboard(): boolean;
}

/** What the lasso action bar needs: where the selection is on screen (px, relative to the surface). */
export interface SelectionInfo {
  count: number;
  rect: { x: number; y: number; w: number; h: number };
  size: Size;
  /** True while it is being dragged. */
  moving: boolean;
}

export interface HudInfo {
  /** Viewport relative to the fitted size (scale 1 = fit width for pages; 1 px per unit for freeform). */
  viewport: Viewport;
  /** Screen px per world unit right now (the relative `viewport.scale` times the fit-width factor). */
  unit: number;
  /** Visible area in page (world) units, clockwise from the top-left of the screen. */
  corners: Array<[number, number]>;
  size: Size;
  /** Bounds of everything written on a freeform canvas (null when empty or in pages mode). */
  bounds: Bounds | null;
  api: ViewApi;
}

export interface EngineConfig {
  mode: ViewMode;
  paper: PaperId;
  pattern: PatternId;
  pages: Stroke[][];
  /** Height of each page in page units (default PAGE_HEIGHT). A long journal entry is one tall page. */
  pageHeights?: number[];
  tool: CanvasTool;
  color?: string;
  size?: number;
  penOnly: boolean;
  locked: boolean;
  /** Relative scale limits (pages: 0.5-4 of fit width; freeform: 0.1-6 px per unit). */
  minScale?: number;
  maxScale?: number;
  maxPageWidth?: number;
  strokeMeta?: () => Partial<Pick<Stroke, "video_time_s">>;
  onChange(pageIndex: number, strokes: Stroke[]): void;
  onViewportChange?(v: Viewport): void;
  onActivePage?(i: number): void;
  onHud?(info: HudInfo): void;
  onSelection?(info: SelectionInfo | null): void;
  /** A finger tap gesture: two fingers undo, three redo, a one-finger double-tap undoes (Pen only). */
  onTapGesture?(g: TapGesture): void;
}

type Mode = "pen" | "highlighter" | "eraser";

interface Draw {
  pointerId: number;
  pointerType: string;
  mode: Mode;
  t0: number;
  page: number;
  points: InkPoint[];
  working: Stroke[];
  changed: boolean;
  lastX: number;
  lastY: number;
  meta: Partial<Pick<Stroke, "video_time_s">>;
  /** Colour and width this stroke is drawn with (fixed when it starts). */
  color: string;
  size: number;
  /** Smoothing level this stroke is drawn and stored with (fixed when it starts). */
  smooth: SmoothLevel;
  /** Eraser: circle radius in page units and whether it cuts strokes (area) or removes them whole. */
  radius: number;
  area: boolean;
  /** Lasso: drawing the loop, or dragging the selection. */
  lasso?: "loop" | "move";
  startX: number;
  startY: number;
}

interface Selection {
  page: number;
  ids: Set<string>;
  dx: number;
  dy: number;
}

let clipboard: Stroke[] | null = null;

type Gesture =
  | { kind: "pan"; id: number; vx: number; vy: number; lastT: number }
  | { kind: "pinch"; ids: [number, number]; start: Pair; v0: Viewport };

function roundedRect(ctx: CanvasRenderingContext2D, w: number, h: number, r: number): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") ctx.roundRect(0, 0, w, h, r);
  else ctx.rect(0, 0, w, h);
}

export interface Els {
  surface: HTMLElement;
  bg: HTMLCanvasElement;
  ink: HTMLCanvasElement;
  live: HTMLCanvasElement;
  world: HTMLElement;
}

export class ViewEngine {
  private cfg: EngineConfig;
  private size: Size | null = null;
  private rect: DOMRect | null = null;
  private v: Viewport | null = null; // relative viewport
  private k0 = 1;
  private dpr = 1;
  private data: Stroke[][] = [];
  private override: { page: number; strokes: Stroke[] } | null = null;
  private raf = 0;
  private dirtyView = true;
  private dirtyLive = false;
  private moved = false;
  private propViewport: Viewport | null = null;
  private lastEmitted: Viewport | null = null;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private hudTimer: ReturnType<typeof setTimeout> | null = null;
  private anim = 0;
  private momentum = 0;
  private draw: Draw | null = null;
  private selection: Selection | null = null;
  private hover: { page: number; x: number; y: number } | null = null;
  private touches = new Map<number, { x: number; y: number }>();
  private gesture: Gesture | null = null;
  private taps = new TapRecognizer();
  private activePage = 0;
  private cachedBounds: { src: Stroke[] | undefined; b: Bounds | null } = { src: undefined, b: null };
  private destroyed = false;
  readonly api: ViewApi;

  constructor(
    private els: Els,
    cfg: EngineConfig,
  ) {
    this.cfg = cfg;
    this.data = cfg.pages;
    this.api = {
      zoomBy: (f) => this.zoomBy(f),
      deleteSelection: () => this.deleteSelection(),
      recolorSelection: (c) => this.recolorSelection(c),
      copySelection: () => this.copySelection(),
      paste: () => this.paste(),
      clearSelection: () => this.clearSelection(),
      hasClipboard: () => !!clipboard?.length,
      reset: () => this.reset(),
      fitAll: () => this.fitAll(),
      centerOn: (x, y) => this.centerOn(x, y),
      goToPage: (i) => {
        if (this.size && this.cfg.mode === "pages") this.setViewport(this.fitPage(clamp(i, 0, Math.max(0, this.data.length - 1))), true);
      },
      setViewport: (v, animate) => this.setViewport(v, animate),
      getViewport: () => this.v,
    };
    const s = els.surface;
    s.addEventListener("pointerdown", this.onDown);
    s.addEventListener("pointermove", this.onMove);
    s.addEventListener("pointerup", this.onUp);
    s.addEventListener("pointercancel", this.onUp);
    s.addEventListener("pointerleave", this.onLeave);
    s.addEventListener("wheel", this.onWheel, { passive: false });
    s.addEventListener("contextmenu", this.onContext);
    document.addEventListener("keydown", this.onKey);
  }

  destroy(): void {
    this.destroyed = true;
    const s = this.els.surface;
    s.removeEventListener("pointerdown", this.onDown);
    s.removeEventListener("pointermove", this.onMove);
    s.removeEventListener("pointerup", this.onUp);
    s.removeEventListener("pointercancel", this.onUp);
    s.removeEventListener("pointerleave", this.onLeave);
    s.removeEventListener("wheel", this.onWheel);
    s.removeEventListener("contextmenu", this.onContext);
    document.removeEventListener("keydown", this.onKey);
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.anim);
    cancelAnimationFrame(this.momentum);
    if (this.settleTimer) clearTimeout(this.settleTimer);
    if (this.hudTimer) clearTimeout(this.hudTimer);
  }

  // -------------------------------------------------------------------------
  // Config in
  // -------------------------------------------------------------------------
  setConfig(cfg: EngineConfig): void {
    const prev = this.cfg;
    this.cfg = cfg;
    if (cfg.pages !== prev.pages && !this.draw) {
      const same = cfg.pages.length === this.data.length && cfg.pages.every((p, i) => p === this.data[i]);
      if (!same) {
        this.data = cfg.pages;
        this.dirtyView = true;
        this.notifyData();
      }
    }
    if (!sameHeights(cfg.pageHeights, prev.pageHeights)) this.dirtyView = true;
    if (cfg.paper !== prev.paper || cfg.pattern !== prev.pattern || cfg.mode !== prev.mode) {
      this.dirtyView = true;
      if (cfg.mode !== prev.mode) this.relayout();
    }
    if (cfg.maxPageWidth !== prev.maxPageWidth) this.relayout();
    if (cfg.tool !== "lasso" && this.selection) this.clearSelection();
    if (cfg.tool !== "eraser" && this.hover) {
      this.hover = null;
      this.dirtyLive = true;
    }
    this.schedule();
  }

  /** The persisted/controlled viewport from the parent. */
  setViewportProp(v: Viewport | null | undefined): void {
    this.propViewport = v ?? null;
    if (!v || !this.size) return;
    if (this.lastEmitted && sameViewport(v, this.lastEmitted, 1e-4)) return;
    if (this.v && sameViewport(v, this.v, 1e-4)) return;
    this.moved = true;
    this.applyView(this.clampView(v), false);
  }

  resize(w: number, h: number): void {
    if (w <= 0 || h <= 0) return;
    const first = !this.size;
    this.size = { w, h };
    this.rect = this.els.surface.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [this.els.bg, this.els.ink, this.els.live]) {
      c.width = Math.round(w * this.dpr);
      c.height = Math.round(h * this.dpr);
    }
    const oldK0 = this.k0;
    this.k0 = this.computeK0();
    if (first || !this.v) {
      this.v = this.clampView(this.propViewport ?? this.initialView());
      this.moved = !!this.propViewport;
    } else if (!this.moved) {
      this.v = this.initialView();
    } else if (oldK0 !== this.k0) {
      this.v = this.clampView(this.v);
    }
    this.dirtyView = true;
    this.schedule();
    this.hud(true);
  }

  private relayout(): void {
    if (!this.size) return;
    this.k0 = this.computeK0();
    if (!this.moved) this.v = this.initialView();
    this.dirtyView = true;
  }

  // -------------------------------------------------------------------------
  // Viewport maths
  // -------------------------------------------------------------------------
  private computeK0(): number {
    if (this.cfg.mode === "freeform" || !this.size) return 1;
    const avail = Math.min(this.size.w - 2 * SIDE_MARGIN, this.cfg.maxPageWidth ?? Infinity);
    return Math.max(0.05, avail / PAGE_WIDTH);
  }

  private limits(): { min: number; max: number } {
    if (this.cfg.mode === "freeform") {
      return { min: this.cfg.minScale ?? FREEFORM_SCALE_RANGE.min, max: this.cfg.maxScale ?? FREEFORM_SCALE_RANGE.max };
    }
    return { min: this.cfg.minScale ?? PAGE_SCALE_RANGE.min, max: this.cfg.maxScale ?? PAGE_SCALE_RANGE.max };
  }

  private abs(v: Viewport): Viewport {
    return { ...v, scale: v.scale * this.k0 };
  }

  private rel(v: Viewport): Viewport {
    return { ...v, scale: v.scale / this.k0 };
  }

  private columnHeight(): number {
    return columnHeight(this.cfg.pageHeights, this.data.length);
  }

  private tops(): number[] {
    return pageTops(this.cfg.pageHeights, this.data.length);
  }

  private topOf(i: number): number {
    return this.cfg.mode === "pages" ? (this.tops()[i] ?? 0) : 0;
  }

  private heightOf(i: number): number {
    return pageHeightAt(this.cfg.pageHeights, i);
  }

  private clampView(v: Viewport): Viewport {
    const { min, max } = this.limits();
    const out = { ...v, scale: clamp(v.scale, min, max) };
    if (this.cfg.mode === "pages") {
      out.x = clamp(out.x, 0, PAGE_WIDTH);
      out.y = clamp(out.y, 0, this.columnHeight());
    }
    return out;
  }

  private freeformBounds(): Bounds | null {
    const src = this.data[0];
    if (this.cachedBounds.src !== src) this.cachedBounds = { src, b: src ? strokesBounds(src) : null };
    return this.cachedBounds.b;
  }

  private initialView(): Viewport {
    const size = this.size!;
    if (this.cfg.mode === "pages") return this.fitPage(0);
    const b = this.freeformBounds();
    if (b) {
      const f = fitRect(size, b, 0.1, 1, 64);
      return this.clampView({ ...f, scale: Math.min(1, f.scale), rotation: 0 });
    }
    return { x: size.w / 2, y: size.h / 2, scale: 1, rotation: 0 };
  }

  /** Fit width with the top of page `i` at the top of the view. */
  private fitPage(i: number): Viewport {
    const size = this.size!;
    const fw = fitWidth(size, PAGE_WIDTH, { margin: SIDE_MARGIN, maxWidth: this.cfg.maxPageWidth, top: this.tops()[i] ?? 0 });
    return { x: fw.x, y: fw.y, scale: 1, rotation: 0 };
  }

  private currentPage(): number {
    if (this.cfg.mode !== "pages" || !this.v) return 0;
    return clamp(pageIndexAtY(this.tops(), this.v.y), 0, Math.max(0, this.data.length - 1));
  }

  // -------------------------------------------------------------------------
  // View changes
  // -------------------------------------------------------------------------
  /** Set the (relative) viewport. User-driven changes go through here. */
  private applyView(v: Viewport, userDriven: boolean): void {
    this.v = v;
    if (userDriven) {
      this.moved = true;
      this.scheduleSettle();
    }
    this.dirtyView = true;
    this.schedule();
    this.hud(false);
  }

  private scheduleSettle(): void {
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => {
      this.settleTimer = null;
      if (this.destroyed || !this.v) return;
      this.lastEmitted = this.v;
      this.cfg.onViewportChange?.(this.v);
      this.hud(true);
    }, SETTLE_MS);
  }

  private stopMotion(): void {
    cancelAnimationFrame(this.anim);
    cancelAnimationFrame(this.momentum);
    this.anim = 0;
    this.momentum = 0;
  }

  setViewport(target: Viewport, animate = false): void {
    if (!this.size || !this.v) return;
    const to = this.clampView(target);
    this.stopMotion();
    if (!animate || typeof requestAnimationFrame === "undefined") {
      this.applyView(to, true);
      return;
    }
    const from = this.v;
    const t0 = performance.now();
    const dur = 180;
    const step = (now: number) => {
      const t = clamp((now - t0) / dur, 0, 1);
      const e = 1 - Math.pow(1 - t, 3);
      const k = from.scale * Math.pow(to.scale / from.scale, e);
      this.applyView(
        {
          x: from.x + (to.x - from.x) * e,
          y: from.y + (to.y - from.y) * e,
          scale: k,
          rotation: 0,
        },
        true,
      );
      if (t < 1) this.anim = requestAnimationFrame(step);
    };
    this.anim = requestAnimationFrame(step);
  }

  private zoomBy(f: number): void {
    if (!this.size || !this.v) return;
    const { min, max } = this.limits();
    const a = zoomAt(this.abs(this.v), this.size, f, this.size.w / 2, this.size.h / 2, min * this.k0, max * this.k0);
    this.setViewport(this.rel(a), true);
  }

  private reset(): void {
    if (!this.size) return;
    if (this.cfg.mode === "pages") {
      const i = this.currentPage();
      const fit = this.fitPage(i);
      // A tall page (long journal entry): fit the width and straighten, but stay where you are along it.
      const tall = this.heightOf(i) > PAGE_HEIGHT && this.v;
      this.setViewport(tall ? { ...fit, y: Math.max(fit.y, this.v!.y) } : fit, true);
    } else {
      this.fitAll();
    }
  }

  private fitAll(): void {
    if (!this.size) return;
    const b = this.freeformBounds();
    if (this.cfg.mode !== "freeform" || !b) {
      this.setViewport(this.cfg.mode === "pages" ? this.fitPage(this.currentPage()) : { x: this.size.w / 2, y: this.size.h / 2, scale: 1, rotation: 0 }, true);
      return;
    }
    const { min } = this.limits();
    const f = fitRect(this.size, b, min, 1.5, 64);
    this.setViewport({ ...f, rotation: 0 }, true);
  }

  private centerOn(x: number, y: number): void {
    if (!this.v) return;
    this.stopMotion();
    this.applyView(this.clampView({ ...this.v, x, y }), true);
  }

  // -------------------------------------------------------------------------
  // Pointer handling
  // -------------------------------------------------------------------------
  private local(e: { clientX: number; clientY: number }): [number, number] {
    const r = this.rect ?? this.els.surface.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  private toWorld(lx: number, ly: number): [number, number] {
    return screenToPage(this.abs(this.v!), this.size!, lx, ly);
  }

  /** The page under a world point, and the point in that page's own units. */
  private pageAt(wx: number, wy: number): { page: number; x: number; y: number } | null {
    if (this.cfg.mode === "freeform") return { page: 0, x: wx, y: wy };
    const tops = this.tops();
    const i = pageIndexAtY(tops, wy);
    if (i < 0 || i >= this.data.length) return null;
    const ly = wy - tops[i];
    if (ly < 0 || ly > this.heightOf(i) || wx < 0 || wx > PAGE_WIDTH) return null;
    return { page: i, x: wx, y: ly };
  }

  private pressure(e: PointerEvent): number {
    return e.pointerType === "mouse" ? 0.5 : e.pressure > 0 ? e.pressure : 0.5;
  }

  private onDown = (e: PointerEvent): void => {
    if (!this.size || !this.v) return;
    const target = e.target as Element | null;
    if (target && target !== this.els.surface && target.closest("button, a, input, textarea, [data-hit]")) return;
    this.rect = this.els.surface.getBoundingClientRect();
    this.stopMotion();
    const cfg = this.cfg;
    const [lx, ly] = this.local(e);

    if (e.pointerType === "touch") {
      // Palm rejection: while a pen or mouse stroke is going, touches are ignored.
      if (this.draw && this.draw.pointerType !== "touch") return;
      if (cfg.penOnly && cfg.locked) return;
      this.touches.set(e.pointerId, { x: lx, y: ly });
      if (!cfg.locked) this.taps.down(e.pointerId, lx, ly, e.timeStamp);
      this.capture(e);
      if (cfg.penOnly) {
        if (this.touches.size === 1) this.startPan(e.pointerId, e.timeStamp);
        else if (this.touches.size >= 2) this.startPinch();
        return;
      }
      // Finger writing is on: a second finger turns the stroke into a gesture.
      if (this.touches.size >= 2) {
        if (cfg.locked) {
          this.touches.delete(e.pointerId);
          return;
        }
        if (this.draw) this.cancelDraw();
        this.startPinch();
        return;
      }
      this.beginStroke(e, lx, ly);
      return;
    }

    if (e.pointerType === "mouse" && e.button !== 0 && !(e.buttons & 32)) return;
    if (this.draw) return;
    // A pen or mouse takes over from any finger gesture.
    this.gesture = null;
    this.touches.clear();
    this.taps.cancel();
    e.preventDefault();
    this.capture(e);
    this.beginStroke(e, lx, ly);
  };

  private capture(e: PointerEvent): void {
    try {
      this.els.surface.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointer */
    }
  }

  private beginStroke(e: PointerEvent, lx: number, ly: number): void {
    const [wx, wy] = this.toWorld(lx, ly);
    const found = this.pageAt(wx, wy);
    const cfg = this.cfg;
    const ts = getToolSettings();
    const { mode, byButton } = resolveMode({ pointerType: e.pointerType, button: e.button, buttons: e.buttons }, cfg.tool, ts);
    const lasso = cfg.tool === "lasso" && !byButton;

    if (lasso) {
      this.beginLasso(e, wx, wy, found);
      return;
    }
    if (this.selection) this.clearSelection();
    if (!found) return;
    // The selected tool supplies colour and width; a stylus button that picks another tool uses that tool's own settings.
    const own = byButton && mode !== cfg.tool ? toolStyle(mode, ts) : null;
    const color = own ? own.color : (cfg.color ?? this.defaultColor(mode));
    const size = own ? own.width : (cfg.size ?? this.defaultSize(mode));
    this.draw = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      mode,
      t0: e.timeStamp,
      page: found.page,
      points: mode === "eraser" ? [] : [{ x: found.x, y: found.y, pressure: this.pressure(e), t: 0 }],
      working: this.data[found.page] ?? [],
      changed: false,
      lastX: found.x,
      lastY: found.y,
      meta: mode === "eraser" ? {} : (cfg.strokeMeta?.() ?? {}),
      color,
      size,
      smooth: ts.smoothing,
      radius: eraserRadius(ts),
      area: ts.eraserMode === "area",
      startX: found.x,
      startY: found.y,
    };
    this.hover = null;
    if (mode === "eraser") this.eraseTo(this.draw, found.x, found.y);
    this.dirtyLive = true;
    this.schedule();
    setPenActivity({ drawing: true, strokes: getPenActivity().strokes + 1 });
  }

  // ---- lasso ---------------------------------------------------------------
  private beginLasso(e: PointerEvent, wx: number, wy: number, found: { page: number; x: number; y: number } | null): void {
    const sel = this.selection;
    if (sel && found && found.page === sel.page) {
      const b = selectionBounds(this.data[sel.page] ?? [], sel.ids);
      const pad = 14 / (this.v!.scale * this.k0);
      if (b && found.x >= b.x - pad && found.x <= b.x + b.w + pad && found.y >= b.y - pad && found.y <= b.y + b.h + pad) {
        this.draw = this.lassoDraw(e, found.page, found.x, found.y, "move");
        this.dirtyLive = true;
        this.schedule();
        this.emitSelection();
        return;
      }
    }
    this.clearSelection();
    const at = found ?? this.pageAt(wx, wy);
    if (!at) return;
    this.draw = this.lassoDraw(e, at.page, at.x, at.y, "loop");
    this.draw.points = [{ x: at.x, y: at.y, pressure: 0.5, t: 0 }];
    this.dirtyLive = true;
    this.schedule();
  }

  private lassoDraw(e: PointerEvent, page: number, x: number, y: number, kind: "loop" | "move"): Draw {
    return {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      mode: "pen",
      t0: e.timeStamp,
      page,
      points: [],
      working: this.data[page] ?? [],
      changed: false,
      lastX: x,
      lastY: y,
      meta: {},
      color: "",
      size: 0,
      smooth: 2,
      radius: 0,
      area: false,
      lasso: kind,
      startX: x,
      startY: y,
    };
  }

  private finishLasso(a: Draw): void {
    if (a.lasso === "loop") {
      const poly = a.points.map((p): [number, number] => [p.x, p.y]);
      const ids = selectStrokesInLasso(this.data[a.page] ?? [], poly);
      this.selection = ids.length ? { page: a.page, ids: new Set(ids), dx: 0, dy: 0 } : null;
      this.emitSelection();
      return;
    }
    const sel = this.selection;
    if (!sel) return;
    const dx = a.lastX - a.startX;
    const dy = a.lastY - a.startY;
    this.override = null;
    if (Math.hypot(dx, dy) > 0.5) {
      const next = translateStrokes(this.data[sel.page] ?? [], sel.ids, dx, dy);
      this.data = this.data.map((s, i) => (i === sel.page ? next : s));
      this.cfg.onChange(sel.page, next);
    }
    sel.dx = 0;
    sel.dy = 0;
    this.dirtyView = true;
    this.emitSelection();
  }

  private editSelection(fn: (strokes: Stroke[], sel: Selection) => Stroke[]): void {
    const sel = this.selection;
    if (!sel) return;
    const next = fn(this.data[sel.page] ?? [], sel);
    this.data = this.data.map((s, i) => (i === sel.page ? next : s));
    this.cfg.onChange(sel.page, next);
    this.dirtyView = true;
    this.schedule();
  }

  private deleteSelection(): void {
    this.editSelection((strokes, sel) => deleteStrokes(strokes, sel.ids));
    this.clearSelection();
  }

  private recolorSelection(color: string): void {
    this.editSelection((strokes, sel) => recolorStrokes(strokes, sel.ids, color));
    this.emitSelection();
  }

  private copySelection(): void {
    const sel = this.selection;
    if (!sel) return;
    clipboard = (this.data[sel.page] ?? []).filter((s) => sel.ids.has(s.id));
  }

  private paste(): boolean {
    if (!clipboard?.length || !this.size || !this.v) return false;
    const page = this.selection?.page ?? this.currentPage();
    const offset = 28;
    const ids = new Set(clipboard.map((s) => s.id));
    const copies = cloneStrokes(clipboard, ids, offset, offset);
    clipboard = copies; // pasting again steps further along
    const fresh = new Set(copies.map((s) => s.id));
    const next = [...(this.data[page] ?? []), ...copies];
    this.data = this.data.map((s, i) => (i === page ? next : s));
    this.cfg.onChange(page, next);
    this.selection = { page, ids: fresh, dx: 0, dy: 0 };
    this.dirtyView = true;
    this.schedule();
    this.emitSelection();
    return true;
  }

  private clearSelection(): void {
    if (!this.selection) return;
    this.selection = null;
    this.override = null;
    this.dirtyLive = true;
    this.dirtyView = true;
    this.schedule();
    this.emitSelection();
  }

  /** Where the selection is on screen, for the action bar. */
  private selectionInfo(moving = false): SelectionInfo | null {
    const sel = this.selection;
    if (!sel || !this.v || !this.size) return null;
    const b = selectionBounds(this.pageStrokes(sel.page), sel.ids);
    if (!b) return null;
    const [x0, y0] = pageToScreen(this.abs(this.v), this.size, b.x, b.y + this.topOf(sel.page));
    const k = this.v.scale * this.k0;
    return { count: sel.ids.size, rect: { x: x0, y: y0, w: b.w * k, h: b.h * k }, size: this.size, moving };
  }

  private emitSelection(): void {
    if (!this.cfg.onSelection || this.destroyed) return;
    const moving = !!(this.draw && this.draw.lasso === "move");
    this.cfg.onSelection(this.draw?.lasso === "loop" ? null : this.selectionInfo(moving));
  }

  private cancelDraw(): void {
    if (!this.draw) return;
    this.draw = null;
    this.override = null;
    this.dirtyLive = true;
    this.dirtyView = true;
    this.schedule();
    setPenActivity({ drawing: false });
  }

  private eraseTo(a: Draw, x: number, y: number): void {
    if (a.area) {
      const res = eraseAreaAlong(a.working, a.lastX, a.lastY, x, y, a.radius);
      if (res.changed) {
        a.working = res.strokes;
        a.changed = true;
        this.override = { page: a.page, strokes: a.working };
        this.dirtyView = true;
      }
    } else {
      const ids = hitStrokesAlong(a.working, a.lastX, a.lastY, x, y, a.radius);
      if (ids.length) {
        const set = new Set(ids);
        a.working = a.working.filter((s) => !set.has(s.id));
        a.changed = true;
        this.override = { page: a.page, strokes: a.working };
        this.dirtyView = true;
      }
    }
    a.lastX = x;
    a.lastY = y;
  }

  private startPan(id: number, t: number): void {
    this.gesture = { kind: "pan", id, vx: 0, vy: 0, lastT: t };
  }

  private startPinch(): void {
    const ids = [...this.touches.keys()].slice(0, 2) as [number, number];
    const a = this.touches.get(ids[0])!;
    const b = this.touches.get(ids[1])!;
    if (!this.v) return;
    this.gesture = { kind: "pinch", ids, start: { a: [a.x, a.y], b: [b.x, b.y] }, v0: this.abs(this.v) };
  }

  private onMove = (e: PointerEvent): void => {
    if (!this.size || !this.v) return;
    const t = this.touches.get(e.pointerId);
    if (t) {
      const [lx, ly] = this.local(e);
      const dx = lx - t.x;
      const dy = ly - t.y;
      t.x = lx;
      t.y = ly;
      this.taps.move(e.pointerId, lx, ly);
      const g = this.gesture;
      if (g?.kind === "pinch") {
        const a = this.touches.get(g.ids[0]);
        const b = this.touches.get(g.ids[1]);
        if (a && b) {
          const { min, max } = this.limits();
          const nv = solveGesture(g.v0, this.size, g.start, { a: [a.x, a.y], b: [b.x, b.y] }, {
            minScale: min * this.k0,
            maxScale: max * this.k0,
          });
          this.applyView(this.clampView(this.rel(nv)), true);
        }
        return;
      }
      if (g?.kind === "pan" && g.id === e.pointerId) {
        const dt = Math.max(1, e.timeStamp - g.lastT);
        g.vx = 0.7 * g.vx + 0.3 * (dx / dt);
        g.vy = 0.7 * g.vy + 0.3 * (dy / dt);
        g.lastT = e.timeStamp;
        this.applyView(this.clampView(this.rel(panByScreen(this.abs(this.v), dx, dy))), true);
        return;
      }
    }
    const a = this.draw;
    if (!a) {
      this.trackHover(e);
      return;
    }
    if (a.pointerId !== e.pointerId) return;
    const list = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
    const events: PointerEvent[] = list.length ? list : [e];
    for (const ev of events) {
      const [lx, ly] = this.local(ev);
      const [wx, wy] = this.toWorld(lx, ly);
      const x = wx;
      const y = wy - this.topOf(a.page);
      if (a.lasso === "move") {
        a.lastX = x;
        a.lastY = y;
        const sel = this.selection;
        if (sel) {
          sel.dx = x - a.startX;
          sel.dy = y - a.startY;
          this.override = { page: sel.page, strokes: translateStrokes(this.data[sel.page] ?? [], sel.ids, sel.dx, sel.dy) };
          this.dirtyView = true;
          this.emitSelection();
        }
      } else if (a.lasso === "loop") {
        a.points.push({ x, y, pressure: 0.5, t: 0 });
      } else if (a.mode === "eraser") this.eraseTo(a, x, y);
      else a.points.push({ x, y, pressure: this.pressure(ev), t: Math.max(0, Math.round(ev.timeStamp - a.t0)) });
    }
    this.dirtyLive = true;
    this.schedule();
  };

  private onUp = (e: PointerEvent): void => {
    let tap: TapGesture | null = null;
    if (this.touches.has(e.pointerId)) {
      this.touches.delete(e.pointerId);
      if (e.type === "pointercancel") this.taps.cancel();
      else {
        const [ux, uy] = this.local(e);
        const ts = getToolSettings();
        tap = this.taps.up(e.pointerId, ux, uy, e.timeStamp, {
          multiFinger: ts.tapUndo,
          doubleTap: ts.doubleTapUndo,
          penOnly: this.cfg.penOnly,
        });
      }
      const g = this.gesture;
      if (g?.kind === "pan" && g.id === e.pointerId) {
        this.gesture = null;
        this.startMomentum(g.vx, g.vy);
      } else if (g?.kind === "pinch" && g.ids.includes(e.pointerId)) {
        this.gesture = null;
        const rest = [...this.touches.keys()];
        if (rest.length >= 2) this.startPinch();
        else if (rest.length === 1 && this.cfg.penOnly && !this.cfg.locked) this.startPan(rest[0], e.timeStamp);
      }
      this.scheduleSettle();
      if (tap) this.cfg.onTapGesture?.(tap);
    }
    const a = this.draw;
    if (!a || a.pointerId !== e.pointerId) return;
    this.draw = null;
    const cfg = this.cfg;
    setPenActivity({ drawing: false });
    if (a.lasso) {
      this.finishLasso(a);
    } else if (a.mode === "eraser") {
      this.override = null;
      if (a.changed) {
        this.data = this.data.map((s, i) => (i === a.page ? a.working : s));
        cfg.onChange(a.page, a.working);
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
      const next = [...(this.data[a.page] ?? []), stroke];
      this.data = this.data.map((s, i) => (i === a.page ? next : s));
      this.paintCommitted(a.page, stroke);
      cfg.onChange(a.page, next);
    }
    this.dirtyLive = true;
    this.schedule();
    try {
      this.els.surface.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  /** Ring cursor for the eraser while the pen or mouse hovers. */
  private trackHover(e: PointerEvent): void {
    if (this.cfg.tool !== "eraser" || e.pointerType === "touch" || !this.v || !this.size) {
      if (this.hover) {
        this.hover = null;
        this.dirtyLive = true;
        this.schedule();
      }
      return;
    }
    const [lx, ly] = this.local(e);
    const [wx, wy] = this.toWorld(lx, ly);
    this.hover = this.pageAt(wx, wy);
    this.dirtyLive = true;
    this.schedule();
  }

  private onLeave = (): void => {
    if (!this.hover) return;
    this.hover = null;
    this.dirtyLive = true;
    this.schedule();
  };

  private onContext = (e: Event): void => e.preventDefault();

  private startMomentum(vx: number, vy: number): void {
    if (Math.hypot(vx, vy) < 0.05) return;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(48, now - last);
      last = now;
      if (!this.v || !this.size) return;
      vx *= Math.pow(0.94, dt / 16);
      vy *= Math.pow(0.94, dt / 16);
      if (Math.hypot(vx, vy) < 0.02) return;
      this.applyView(this.clampView(this.rel(panByScreen(this.abs(this.v), vx * dt, vy * dt))), true);
      this.momentum = requestAnimationFrame(step);
    };
    this.momentum = requestAnimationFrame(step);
  }

  private onWheel = (e: WheelEvent): void => {
    if (!this.size || !this.v) return;
    e.preventDefault();
    this.stopMotion();
    this.rect = this.els.surface.getBoundingClientRect();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.size.h : 1;
    const dx = e.deltaX * unit;
    const dy = e.deltaY * unit;
    const { min, max } = this.limits();
    if (e.ctrlKey || e.metaKey) {
      const k = Math.abs(dy) < 20 ? 0.01 : 0.0035;
      const f = Math.exp(-clamp(dy, -60, 60) * k);
      const [lx, ly] = this.local(e);
      const a = zoomAt(this.abs(this.v), this.size, f, lx, ly, min * this.k0, max * this.k0);
      this.applyView(this.clampView(this.rel(a)), true);
      return;
    }
    const sx = e.shiftKey ? dy || dx : dx;
    const sy = e.shiftKey ? 0 : dy;
    this.applyView(this.clampView(this.rel(panByScreen(this.abs(this.v), -sx, -sy))), true);
  };

  private onKey = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    if (document.querySelector('[role="dialog"], [role="menu"]')) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (!this.els.surface.isConnected || this.els.surface.offsetParent === null) return;
    switch (e.key) {
      case "+":
      case "=":
        this.zoomBy(1.25);
        break;
      case "-":
      case "_":
        this.zoomBy(0.8);
        break;
      case "0":
        this.reset();
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  private defaultColor(mode: Mode): string {
    return mode === "highlighter" ? HIGHLIGHT_DEFAULT : INK_TOKEN;
  }

  private defaultSize(mode: Mode): number {
    return mode === "highlighter" ? 18 : 5;
  }

  // -------------------------------------------------------------------------
  // HUD (throttled)
  // -------------------------------------------------------------------------
  private hud(now: boolean): void {
    if (!this.cfg.onHud) return;
    if (now) {
      if (this.hudTimer) clearTimeout(this.hudTimer);
      this.hudTimer = null;
      this.emitHud();
      return;
    }
    if (this.hudTimer) return;
    this.hudTimer = setTimeout(() => {
      this.hudTimer = null;
      this.emitHud();
    }, HUD_MS);
  }

  private emitHud(): void {
    if (this.destroyed || !this.v || !this.size) return;
    this.cfg.onHud?.({
      viewport: this.v,
      unit: this.v.scale * this.k0,
      corners: viewCorners(this.abs(this.v), this.size),
      size: this.size,
      bounds: this.cfg.mode === "freeform" ? this.freeformBounds() : null,
      api: this.api,
    });
    if (this.selection) this.emitSelection();
    const p = this.currentPage();
    if (p !== this.activePage) {
      this.activePage = p;
      this.cfg.onActivePage?.(p);
    }
  }

  /** Called when the data changed (the minimap needs the new bounds). */
  notifyData(): void {
    this.hud(false);
  }

  // -------------------------------------------------------------------------
  // Painting
  // -------------------------------------------------------------------------
  schedule(): void {
    if (!this.raf && !this.destroyed) this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (): void => {
    this.raf = 0;
    if (!this.size || !this.v || this.destroyed) return;
    if (this.dirtyView) {
      this.dirtyView = false;
      this.paintBackground();
      this.paintInk();
      this.placeWorld();
    }
    if (this.dirtyLive || this.draw) {
      this.dirtyLive = false;
      this.paintLive();
    }
  };

  private placeWorld(): void {
    const m = pageMatrix(this.abs(this.v!), this.size!);
    this.els.world.style.transform = `matrix(${m.map((n) => n.toFixed(5)).join(",")})`;
    const v = this.v!;
    this.els.surface.dataset.view = [v.x, v.y, v.scale, 0].map((n) => Math.round(n * 1000) / 1000).join(",");
    this.els.surface.dataset.unit = String(Math.round(v.scale * this.k0 * 1000) / 1000);
  }

  /** Context with page `i`'s units mapped to device pixels. */
  private pageCtx(canvas: HTMLCanvasElement, i: number): CanvasRenderingContext2D | null {
    const ctx = canvas.getContext("2d");
    if (!ctx || !this.v || !this.size) return null;
    const [a, b, c, d, e, f] = pageMatrix(this.abs(this.v), this.size);
    const oy = this.topOf(i);
    const k = this.dpr;
    ctx.setTransform(a * k, b * k, c * k, d * k, (e + c * oy) * k, (f + d * oy) * k);
    return ctx;
  }

  private visiblePages(): number[] {
    if (this.cfg.mode === "freeform") return [0];
    const box = viewBounds(this.abs(this.v!), this.size!, 4);
    const out: number[] = [];
    const tops = this.tops();
    for (let i = 0; i < this.data.length; i++) {
      const top = tops[i];
      if (top <= box.y + box.h && top + this.heightOf(i) >= box.y && box.x <= PAGE_WIDTH && box.x + box.w >= 0) out.push(i);
    }
    return out;
  }

  private paintBackground(): void {
    const c = this.els.bg;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const abs = this.abs(this.v!);
    if (this.cfg.mode === "freeform") {
      drawInfiniteBackground(ctx, this.cfg.paper, this.cfg.pattern, abs, this.size!, this.dpr);
      return;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    const radius = 18;
    const box = viewBounds(abs, this.size!, 4);
    for (const i of this.visiblePages()) {
      const p = this.pageCtx(c, i);
      if (!p) continue;
      const h = this.heightOf(i);
      const top = this.topOf(i);
      p.save();
      p.beginPath();
      roundedRect(p, PAGE_WIDTH, h, radius);
      p.clip();
      drawBackground(p, this.cfg.paper, effectivePattern(this.cfg.pattern), PAGE_WIDTH, h, { y0: box.y - top, y1: box.y + box.h - top });
      p.restore();
    }
  }

  private pageStrokes(i: number): Stroke[] {
    return this.override && this.override.page === i ? this.override.strokes : (this.data[i] ?? []);
  }

  private paintInk(): void {
    const c = this.els.ink;
    const ctx0 = c.getContext("2d");
    if (!ctx0) return;
    ctx0.setTransform(1, 0, 0, 1, 0, 0);
    ctx0.clearRect(0, 0, c.width, c.height);
    const abs = this.abs(this.v!);
    const view = viewBounds(abs, this.size!, 2);
    const minDim = 0.6 / abs.scale;
    const hair = abs.scale < 0.7 ? 1 / abs.scale : 0;
    for (const i of this.visiblePages()) {
      const ctx = this.pageCtx(c, i);
      if (!ctx) continue;
      const oy = this.topOf(i);
      const local: Bounds = { x: view.x, y: view.y - oy, w: view.w, h: view.h };
      ctx.save();
      if (this.cfg.mode === "pages") {
        ctx.beginPath();
        roundedRect(ctx, PAGE_WIDTH, this.heightOf(i), 18);
        ctx.clip();
      }
      for (const s of this.pageStrokes(i)) {
        const b = strokeBounds(s);
        if (b.w < minDim && b.h < minDim) continue;
        if (!boundsIntersect(b, local)) continue;
        drawStrokeCached(ctx, s, this.cfg.paper, hair);
      }
      ctx.restore();
    }
  }

  /** Add one finished stroke to the ink layer without redrawing everything. */
  private paintCommitted(page: number, stroke: Stroke): void {
    const ctx = this.pageCtx(this.els.ink, page);
    if (!ctx) return;
    ctx.save();
    if (this.cfg.mode === "pages") {
      ctx.beginPath();
      roundedRect(ctx, PAGE_WIDTH, this.heightOf(page), 18);
      ctx.clip();
    }
    drawStrokeCached(ctx, stroke, this.cfg.paper);
    ctx.restore();
  }

  private paintLive(): void {
    const c = this.els.live;
    const base = c.getContext("2d");
    if (!base) return;
    base.setTransform(1, 0, 0, 1, 0, 0);
    base.clearRect(0, 0, c.width, c.height);
    const a = this.draw;
    const paper = this.cfg.paper;
    const accent = PAPERS[paper].accent;
    const px = 1 / (this.v!.scale * this.k0); // one screen px in page units

    if (!a) {
      const sel = this.selection;
      if (sel) this.paintSelection(sel, accent, px);
      else if (this.hover && this.cfg.tool === "eraser") {
        this.paintRing(this.hover.page, this.hover.x, this.hover.y, eraserRadius(getToolSettings()), accent, px, false);
      }
      return;
    }
    if (a.lasso === "move") {
      if (this.selection) this.paintSelection(this.selection, accent, px);
      return;
    }
    if (a.mode === "eraser" && !a.lasso) {
      this.paintRing(a.page, a.lastX, a.lastY, a.radius, accent, px, true);
      return;
    }
    const ctx = this.pageCtx(c, a.page);
    if (!ctx) return;
    ctx.save();
    if (this.cfg.mode === "pages") {
      ctx.beginPath();
      ctx.rect(0, 0, PAGE_WIDTH, this.heightOf(a.page));
      ctx.clip();
    }
    if (a.lasso === "loop") {
      ctx.lineWidth = 1.5 * px;
      ctx.strokeStyle = accent;
      ctx.fillStyle = accent;
      ctx.setLineDash([6 * px, 5 * px]);
      ctx.beginPath();
      a.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
      ctx.globalAlpha = 0.08;
      ctx.closePath();
      ctx.fill();
    } else {
      drawStroke(ctx, { id: "live", tool: a.mode as "pen" | "highlighter", color: a.color, size: a.size, smooth: a.smooth, points: a.points }, { paper });
    }
    ctx.restore();
  }

  private paintRing(page: number, x: number, y: number, r: number, accent: string, px: number, filled: boolean): void {
    const ctx = this.pageCtx(this.els.live, page);
    if (!ctx) return;
    ctx.save();
    if (this.cfg.mode === "pages") {
      ctx.beginPath();
      ctx.rect(0, 0, PAGE_WIDTH, this.heightOf(page));
      ctx.clip();
    }
    ctx.lineWidth = 1.5 * px;
    ctx.strokeStyle = accent;
    ctx.fillStyle = accent;
    if (filled) {
      ctx.globalAlpha = 0.15;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private paintSelection(sel: Selection, accent: string, px: number): void {
    const ctx = this.pageCtx(this.els.live, sel.page);
    if (!ctx) return;
    const b = selectionBounds(this.pageStrokes(sel.page), sel.ids);
    if (!b) return;
    ctx.save();
    ctx.strokeStyle = accent;
    ctx.fillStyle = accent;
    ctx.lineWidth = 1.5 * px;
    ctx.setLineDash([6 * px, 4 * px]);
    const pad = 6 * px;
    ctx.globalAlpha = 0.07;
    ctx.fillRect(b.x - pad, b.y - pad, b.w + 2 * pad, b.h + 2 * pad);
    ctx.globalAlpha = 0.9;
    ctx.strokeRect(b.x - pad, b.y - pad, b.w + 2 * pad, b.h + 2 * pad);
    ctx.restore();
  }

  /** Test/debug helper: screen position of a page point. */
  pageToLocal(page: number, x: number, y: number): [number, number] | null {
    if (!this.v || !this.size) return null;
    return pageToScreen(this.abs(this.v), this.size, x, y + this.topOf(page));
  }
}
