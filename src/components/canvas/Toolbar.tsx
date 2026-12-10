"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PAPERS, PATTERNS, effectivePattern, type PaperId, type PatternId } from "@/lib/paper";
import { resolveColor } from "@/lib/ink/render";
import {
  HIGHLIGHTER_COLORS as HIGHLIGHTER_SWATCHES,
  PEN_COLORS,
  getPenActivity,
  getToolSettingsVersion,
  setToolSettings,
  subscribePenActivity,
  toolStyle,
  useToolSettings,
  withColor,
  withCustomColor,
  withPreset,
  withSmoothing,
  withWidth,
  type EraserMode,
} from "@/lib/tools/settings";
import { widthToPos, type ToolKind } from "@/lib/tools/slider";
import type { CanvasTool, ViewTool } from "./InkCanvas";
import { ToolPopover } from "./ToolPopover";
import { EDGE_GAP, PILL_HEIGHT, STRIP_WIDTH, useToolbarPlacement } from "./toolbarLayout";

/** Pen swatches. Slots 0 and 1 are tokens that follow the paper (ink, accent). */
export function penColors(): string[] {
  return [...PEN_COLORS];
}

export const HIGHLIGHTER_COLORS: string[] = [...HIGHLIGHTER_SWATCHES];

/**
 * The colour to draw with for a tool: what the toolbar last set for it (each tool remembers its own).
 * `slot` is ignored; it stays in the signature so older callers keep compiling.
 */
export function colorFor(tool: ViewTool, paper: PaperId, slot?: number): string {
  void paper;
  void slot;
  return toolStyle(tool === "highlighter" ? "highlighter" : "pen").color;
}

/** The width to draw with for a tool (page units). `step` is ignored; kept so older callers keep compiling. */
export function sizeFor(tool: ViewTool, step?: number): number {
  void step;
  return toolStyle(tool === "highlighter" ? "highlighter" : "pen").width;
}

export interface ToolbarProps<T extends ViewTool = CanvasTool> {
  tool: T;
  onTool(t: NoInfer<T>): void;
  paper: PaperId;
  onPaper(p: PaperId): void;
  pattern: PatternId;
  onPattern(p: PatternId): void;
  /**
   * Legacy slot/step props. Colour and width now live in the shared tool settings (see colorFor / sizeFor);
   * these callbacks are still called with a changing number whenever a colour or width changes, so a parent
   * that memoises on them re-reads colorFor and sizeFor. New callers can leave them out.
   */
  colorSlot?: number;
  onColorSlot?(i: number): void;
  sizeStep?: number;
  onSizeStep?(i: number): void;
  penOnly: boolean;
  onPenOnly(v: boolean): void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo(): void;
  onRedo(): void;
  /**
   * Position the toolbar itself: a vertical strip on the edge opposite the writing hand in landscape and a
   * bottom pill in portrait, with auto-hide. Put it inside a `relative` box that also wraps the canvas, and pad
   * the canvas with useToolbarLayout().insets. Without it the toolbar is an inline pill (the old behaviour).
   */
  floating?: boolean;
  /** Show the lasso tool (only the movable-view canvas supports it). */
  lasso?: boolean;
  /** On-screen px per page unit for the live preview. Default: read from the canvas. */
  previewScale?: number;
}

const SWATCH: Record<PaperId, string> = { sepia: "#EBDDBF", white: "#FFFFFF", black: "#0B0B0C" };

function Icon({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const btn =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#A78BFA] disabled:opacity-35 disabled:cursor-not-allowed";

function ToolButton(props: {
  label: string;
  pressed?: boolean;
  onClick(): void;
  disabled?: boolean;
  expanded?: boolean;
  shortcut?: string;
  testId?: string;
  children: ReactNode;
}) {
  const { label, pressed, onClick, disabled, expanded, shortcut, testId, children } = props;
  const on = pressed || expanded;
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed === undefined ? undefined : pressed}
      aria-expanded={expanded}
      aria-haspopup={expanded === undefined ? undefined : "dialog"}
      aria-keyshortcuts={shortcut}
      data-testid={testId}
      title={shortcut ? `${label} (${shortcut})` : label}
      disabled={disabled}
      onClick={onClick}
      className={`${btn} ${on ? "bg-[#1C1C1C] text-white" : "text-[#BDBDBD] hover:bg-[#141414] hover:text-white"}`}
    >
      {children}
    </button>
  );
}

type Panel = ToolKind | "paper" | null;

function readUnit(override?: number): number {
  if (override && override > 0) return override;
  if (typeof document === "undefined") return 0.8;
  const el = document.querySelector<HTMLElement>('[data-testid="ink-live"]');
  const u = Number(el?.dataset.unit ?? el?.dataset.scale);
  return Number.isFinite(u) && u > 0 ? u : 0.8;
}

export function Toolbar<T extends ViewTool = CanvasTool>(p: ToolbarProps<T>) {
  const floating = !!p.floating;
  const settings = useToolSettings();
  const placement = useToolbarPlacement();
  const side = floating && placement === "side";
  const [panel, setPanel] = useState<Panel>(null);
  const [hidden, setHidden] = useState(false);
  const [unit, setUnit] = useState(0.8);
  const rootRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const hiddenRef = useRef(false);
  const propsRef = useRef(p);
  useEffect(() => {
    propsRef.current = p;
    hiddenRef.current = hidden;
  });

  const autoHide = floating && settings.autoHide;
  const isHidden = autoHide && hidden;

  // Tell an old-style parent (slot/step props) that colour or width changed, so it re-reads colorFor and sizeFor.
  const bump = () => {
    const v = getToolSettingsVersion();
    propsRef.current.onSizeStep?.(v);
    propsRef.current.onColorSlot?.(v);
  };
  const change = (fn: Parameters<typeof setToolSettings>[0]) => {
    setToolSettings(fn);
    bump();
  };

  // Close popovers on outside press or Escape.
  useEffect(() => {
    if (!panel) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t?.closest("[data-toolbar-part]") || !rootRef.current?.contains(t)) setPanel(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPanel(null);
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [panel]);

  // Desktop shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const cur = propsRef.current;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) cur.onRedo();
        else cur.onUndo();
      } else if (mod && k === "y") {
        e.preventDefault();
        cur.onRedo();
      } else if (!mod && !e.altKey) {
        if (k === "p") cur.onTool("pen" as T);
        else if (k === "h") cur.onTool("highlighter" as T);
        else if (k === "e") cur.onTool("eraser" as T);
        else if (k === "l" && cur.lasso) cur.onTool("lasso" as T);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Auto-hide: after about 3 s of continuous drawing the toolbar fades to an edge handle.
  useEffect(() => {
    if (!autoHide) return;
    let sessionStart = 0;
    let lastEnd = 0;
    let wasDrawing = false;
    let seen = getPenActivity().strokes;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const check = () => {
      timer = null;
      const now = performance.now();
      const a = getPenActivity();
      if (a.drawing || now - lastEnd < 2000) setHidden(true);
      sessionStart = 0;
    };
    const unsub = subscribePenActivity(() => {
      const a = getPenActivity();
      const now = performance.now();
      if (a.strokes !== seen) {
        seen = a.strokes;
        setPanel(null); // popovers close on the first stroke
        if (!sessionStart || now - lastEnd > 2000) {
          sessionStart = now;
          if (timer) clearTimeout(timer);
          timer = setTimeout(check, 3000);
        }
      }
      if (wasDrawing && !a.drawing) lastEnd = now;
      wasDrawing = a.drawing;
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, [autoHide]);

  // Bring it back: a finger tap outside the canvas, or the pen hovering / lifting close to the strip.
  useEffect(() => {
    if (!autoHide) return;
    let dwell: ReturnType<typeof setTimeout> | null = null;
    const cancel = () => {
      if (dwell) clearTimeout(dwell);
      dwell = null;
    };
    const near = (x: number, y: number): boolean => {
      const r = stripRef.current?.getBoundingClientRect();
      if (!r) return false;
      const dx = Math.max(r.left - x, 0, x - r.right);
      const dy = Math.max(r.top - y, 0, y - r.bottom);
      return Math.hypot(dx, dy) <= 64;
    };
    const reveal = () => {
      dwell = null;
      setHidden(false);
    };
    const onMove = (e: PointerEvent) => {
      if (!hiddenRef.current || e.pointerType === "touch" || (e.buttons & 1) !== 0) {
        cancel();
        return;
      }
      if (near(e.clientX, e.clientY)) {
        if (!dwell) dwell = setTimeout(reveal, 400);
      } else cancel();
    };
    const onUp = (e: PointerEvent) => {
      if (!hiddenRef.current || e.pointerType === "touch") return;
      cancel();
      if (near(e.clientX, e.clientY)) dwell = setTimeout(reveal, 1500);
    };
    const onDown = (e: PointerEvent) => {
      cancel();
      if (!hiddenRef.current || e.pointerType !== "touch") return;
      const t = e.target as Element | null;
      if (t?.closest('[data-testid="ink-live"]')) return;
      setHidden(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      cancel();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, [autoHide]);

  const colorTool: "pen" | "highlighter" | null = p.tool === "pen" ? "pen" : p.tool === "highlighter" ? "highlighter" : null;
  const widthTool: ToolKind | null = p.tool === "lasso" ? null : p.tool;
  const dotColor = colorTool ? settings[colorTool].color : settings.pen.color;
  const dotWidth = widthTool === "eraser" ? settings.eraser.width : widthTool ? settings[widthTool].width : settings.pen.width;
  const toggle = (which: Exclude<Panel, null>) => {
    setUnit(readUnit(p.previewScale)); // the preview needs the real zoom, read when a popover opens
    setPanel((cur) => (cur === which ? null : which));
  };

  const selectTool = (t: ViewTool) => {
    const tool: ViewTool = p.tool;
    if (tool === t && t !== "lasso") {
      toggle(t);
      return;
    }
    setPanel(null);
    p.onTool(t as T);
  };

  const divider = (key: string) =>
    side ? (
      <span key={key} aria-hidden="true" className="my-0.5 h-px w-6 shrink-0 self-center bg-[#262626]" />
    ) : (
      <span key={key} aria-hidden="true" className={`mx-0.5 h-6 w-px shrink-0 self-center bg-[#262626] ${floating ? "" : "hidden sm:block"}`} />
    );

  // ----- positions ----------------------------------------------------------
  const handRight = settings.hand === "right";
  const stripStyle: CSSProperties = !floating
    ? {}
    : side
      ? { position: "absolute", top: "50%", transform: "translateY(-50%)", [handRight ? "left" : "right"]: EDGE_GAP, width: STRIP_WIDTH, maxHeight: `calc(100% - ${EDGE_GAP * 2}px)` }
      : {
          position: "absolute",
          left: "50%",
          transform: "translateX(-50%)",
          bottom: `calc(${EDGE_GAP}px + env(safe-area-inset-bottom, 0px))`,
          height: PILL_HEIGHT,
          maxWidth: "min(720px, calc(100% - 16px))",
        };
  const popStyle: CSSProperties = !floating
    ? { width: "min(360px, calc(100vw - 16px))" }
    : side
      ? {
          position: "absolute",
          top: "50%",
          transform: "translateY(-50%)",
          [handRight ? "left" : "right"]: EDGE_GAP + STRIP_WIDTH + 8,
          width: 300,
          maxHeight: `calc(100% - ${EDGE_GAP * 2}px)`,
        }
      : {
          position: "absolute",
          left: "50%",
          transform: "translateX(-50%)",
          bottom: `calc(${EDGE_GAP + PILL_HEIGHT + 8}px + env(safe-area-inset-bottom, 0px))`,
          width: "min(360px, calc(100% - 16px))",
          maxHeight: `calc(100% - ${EDGE_GAP + PILL_HEIGHT + 24}px)`,
        };

  const fadeCls = "transition-opacity duration-[180ms] motion-reduce:transition-none";
  const popCls =
    "pointer-events-auto z-20 overflow-y-auto rounded-2xl border border-[#262626] bg-[#0A0A0A] p-3 shadow-[0_8px_30px_rgba(0,0,0,0.8)]";

  const dotSize = 4 + 18 * widthToPos(widthTool ?? "pen", dotWidth);

  const popover =
    panel === "paper" ? (
      <div role="dialog" aria-label="Paper and pattern" data-toolbar-part className={`${popCls} ${floating ? "" : "absolute bottom-full left-1/2 mb-2 -translate-x-1/2"}`} style={popStyle}>
        <div className="flex flex-col gap-3">
          <div className="text-xs font-medium text-[#9A9A9A]">Paper</div>
          <div role="radiogroup" aria-label="Paper" className="flex gap-2">
            {(Object.keys(PAPERS) as PaperId[]).map((id) => {
              const on = p.paper === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={`${PAPERS[id].label} paper`}
                  title={`${PAPERS[id].label} paper`}
                  onClick={() => p.onPaper(id)}
                  className={`flex h-11 flex-1 items-center justify-center rounded-xl ${on ? "bg-[#1C1C1C]" : "hover:bg-[#141414]"}`}
                >
                  <span
                    className="block h-[30px] w-[30px] rounded-full"
                    style={{
                      background: SWATCH[id],
                      boxShadow: on ? "inset 0 0 0 1px #3A3A3A, 0 0 0 2px #0A0A0A, 0 0 0 4px #A78BFA" : "inset 0 0 0 1px #3A3A3A",
                    }}
                  />
                </button>
              );
            })}
          </div>
          <div className="text-xs font-medium text-[#9A9A9A]">Pattern</div>
          <div role="group" aria-label="Pattern" className="grid grid-cols-2 gap-1">
            {PATTERNS.map((pt) => (
              <button
                key={pt.id}
                type="button"
                aria-label={`${pt.label} pattern`}
                aria-pressed={effectivePattern(p.pattern) === pt.id}
                onClick={() => p.onPattern(pt.id)}
                className={`h-11 rounded-xl text-sm font-medium ${
                  effectivePattern(p.pattern) === pt.id ? "bg-[#1C1C1C] text-white" : "text-[#BDBDBD] hover:bg-[#141414]"
                }`}
              >
                {pt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    ) : panel ? (
      <div
        role="dialog"
        aria-label={panel === "pen" ? "Pen settings" : panel === "highlighter" ? "Highlighter settings" : "Eraser settings"}
        data-testid="tool-popover"
        data-toolbar-part
        className={`${popCls} ${floating ? "" : "absolute bottom-full left-1/2 mb-2 -translate-x-1/2"}`}
        style={popStyle}
      >
        <ToolPopover
          kind={panel}
          settings={settings}
          paper={p.paper}
          unit={unit}
          onWidth={(v) => change((s) => withWidth(s, panel, v))}
          onSavePreset={(i) => change((s) => withPreset(s, panel, i, panel === "eraser" ? s.eraser.width : s[panel].width))}
          onColor={(c) => change((s) => withColor(s, panel === "highlighter" ? "highlighter" : "pen", c))}
          onCustomColor={(c) => change((s) => withCustomColor(withColor(s, panel === "highlighter" ? "highlighter" : "pen", c), c))}
          onEraserMode={(m: EraserMode) => change((s) => ({ ...s, eraserMode: m }))}
          onSmoothing={(v) => change((s) => withSmoothing(s, v))}
        />
      </div>
    ) : null;

  const strip = (
    <div
      ref={stripRef}
      role="toolbar"
      aria-label="Drawing tools"
      aria-orientation={side ? "vertical" : "horizontal"}
      data-testid="toolbar"
      data-placement={floating ? placement : "inline"}
      data-hidden={isHidden ? "true" : "false"}
      data-toolbar-part
      inert={isHidden ? true : undefined}
      style={stripStyle}
      className={`${floating ? "pointer-events-auto z-10" : "relative"} flex max-w-full items-center gap-2 rounded-2xl border border-[#262626] bg-black p-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.7)] ${
        side ? "flex-col overflow-y-auto overflow-x-hidden [scrollbar-width:none]" : "overflow-x-auto overflow-y-hidden [scrollbar-width:none]"
      } ${floating ? fadeCls : ""} ${isHidden ? "pointer-events-none opacity-0" : "opacity-100"}`}
    >
      <ToolButton label="Undo" shortcut="Control+Z" testId="undo" disabled={!p.canUndo} onClick={p.onUndo}>
        <Icon>
          <path d="M9 14 4 9l5-5" />
          <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
        </Icon>
      </ToolButton>
      <ToolButton label="Redo" shortcut="Control+Shift+Z" testId="redo" disabled={!p.canRedo} onClick={p.onRedo}>
        <Icon>
          <path d="m15 14 5-5-5-5" />
          <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
        </Icon>
      </ToolButton>
      {divider("d1")}
      <ToolButton label="Pen" shortcut="P" testId="tool-pen" pressed={p.tool === "pen"} expanded={panel === "pen" ? true : undefined} onClick={() => selectTool("pen")}>
        <Icon>
          <path d="M3 21c3-1 5-3 7-6l6-9 2 1-5 10c-2 3-5 4-10 4z" />
        </Icon>
      </ToolButton>
      <ToolButton label="Highlighter" shortcut="H" testId="tool-highlighter" pressed={p.tool === "highlighter"} expanded={panel === "highlighter" ? true : undefined} onClick={() => selectTool("highlighter")}>
        <Icon>
          <path d="m9 11 6-6 4 4-6 6" />
          <path d="M9 11 5 15v4h4l4-4" />
        </Icon>
      </ToolButton>
      <ToolButton label="Eraser" shortcut="E" testId="tool-eraser" pressed={p.tool === "eraser"} expanded={panel === "eraser" ? true : undefined} onClick={() => selectTool("eraser")}>
        <Icon>
          <path d="m7 21-4-4 11-11 6 6-8 9z" />
          <path d="M7 21h13" />
        </Icon>
      </ToolButton>
      {p.lasso && (
        <ToolButton label="Lasso" shortcut="L" testId="tool-lasso" pressed={p.tool === "lasso"} onClick={() => selectTool("lasso")}>
          <Icon>
            <path d="M12 4c-4.5 0-8 2-8 4.7S7.5 13 12 13s8-1.6 8-4.3S16.5 4 12 4z" strokeDasharray="3 2.5" />
            <path d="M9 13.5c-1 1.5-1 3.3 0 4.5 1 1.1 2.7.9 3-.5" />
          </Icon>
        </ToolButton>
      )}
      {divider("d2")}
      <button
        type="button"
        aria-label="Colour"
        aria-expanded={colorTool !== null && panel === colorTool}
        aria-haspopup="dialog"
        data-testid="colour-dot"
        disabled={colorTool === null}
        onClick={() => colorTool && toggle(colorTool)}
        className={`${btn} ${colorTool !== null && panel === colorTool ? "bg-[#1C1C1C]" : "hover:bg-[#141414]"}`}
      >
        <span
          className="block size-6 rounded-full border-2 border-[#3A3A3A]"
          style={{ background: colorTool === null ? "#262626" : resolveColor(dotColor, p.paper) }}
        />
      </button>
      <button
        type="button"
        aria-label="Thickness"
        title={widthTool === "eraser" ? "Eraser size" : "Thickness"}
        aria-expanded={widthTool !== null && panel === widthTool}
        aria-haspopup="dialog"
        data-testid="thickness-dot"
        data-width={dotWidth}
        disabled={widthTool === null}
        onClick={() => widthTool && toggle(widthTool)}
        className={`${btn} ${widthTool !== null && panel === widthTool ? "bg-[#1C1C1C]" : "hover:bg-[#141414]"}`}
      >
        {widthTool === null ? (
          <span className="block size-3 rounded-full bg-[#3A3A3A]" />
        ) : widthTool === "eraser" ? (
          <span className="block rounded-full border-2 border-[#BDBDBD]" style={{ width: Math.max(8, dotSize), height: Math.max(8, dotSize) }} />
        ) : (
          <span className="block rounded-full" style={{ width: dotSize, height: dotSize, background: resolveColor(dotColor, p.paper), boxShadow: "0 0 0 1px #3A3A3A" }} />
        )}
      </button>
      <ToolButton label="Paper and pattern" testId="paper-button" expanded={panel === "paper"} onClick={() => toggle("paper")}>
        <Icon>
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
          <path d="M14 3v5h5M9 13h6M9 17h6" />
        </Icon>
      </ToolButton>
      <button
        type="button"
        aria-label="Pen only"
        aria-pressed={p.penOnly}
        data-testid="pen-only"
        title="Pen only: fingers scroll instead of drawing"
        onClick={() => p.onPenOnly(!p.penOnly)}
        className={`${btn} ${p.penOnly ? "bg-[#A78BFA] text-[#0A0A0A]" : "text-[#BDBDBD] hover:bg-[#141414]"}`}
      >
        <Icon size={20}>
          <path d="M12 3a3 3 0 0 0-3 3v6l-2-1.5a1.7 1.7 0 0 0-2.3 2.4L9 20h8l2-6V9a2 2 0 0 0-4 0V6a3 3 0 0 0-3-3z" />
        </Icon>
      </button>
    </div>
  );

  const handle = floating && autoHide && (
    <button
      type="button"
      aria-label="Show toolbar"
      data-testid="toolbar-handle"
      data-toolbar-part
      tabIndex={isHidden ? 0 : -1}
      onClick={() => setHidden(false)}
      style={
        side
          ? { position: "absolute", top: "50%", transform: "translateY(-50%)", [handRight ? "left" : "right"]: 0, width: 28, height: 96 }
          : { position: "absolute", left: "50%", transform: "translateX(-50%)", bottom: 0, width: 96, height: 28 }
      }
      className={`pointer-events-auto z-10 flex items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA] ${fadeCls} ${
        isHidden ? "opacity-100" : "pointer-events-none opacity-0"
      } ${side ? (handRight ? "justify-start" : "justify-end") : "items-end"}`}
    >
      <span
        aria-hidden="true"
        className="block rounded-full bg-[#5A5A5A]"
        style={side ? { width: 4, height: 44 } : { width: 44, height: 4, marginBottom: 6 }}
      />
    </button>
  );

  return (
    <div ref={rootRef} className={floating ? "pointer-events-none absolute inset-0 z-30" : "relative max-w-full"}>
      {strip}
      {popover}
      {handle}
    </div>
  );
}

