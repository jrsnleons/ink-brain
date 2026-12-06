"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { PAPERS, PATTERNS, effectivePattern, type PaperId, type PatternId } from "@/lib/paper";
import { ACCENT_TOKEN, HIGHLIGHTER_SIZES, INK_TOKEN, PEN_SIZES, PEN_SIZE_LABELS, resolveColor } from "@/lib/ink/render";
import type { CanvasTool } from "./InkCanvas";

/** Colour slots keep their meaning when the paper changes (slot 0 is the paper's ink, stored as the token "ink"). */
export function penColors(): string[] {
  // Slots 0 and 1 are tokens that follow the paper; the rest are literals that read on all three papers.
  return [INK_TOKEN, ACCENT_TOKEN, "#E5484D", "#3B82F6", "#22A06B"];
}

export const HIGHLIGHTER_COLORS = ["#FACC15", "#4ADE80", "#F472B6", "#60A5FA"];

export function colorFor(tool: CanvasTool, paper: PaperId, slot: number): string {
  if (tool === "highlighter") return HIGHLIGHTER_COLORS[Math.min(slot, HIGHLIGHTER_COLORS.length - 1)];
  const list = penColors();
  return list[Math.min(slot, list.length - 1)];
}

export function sizeFor(tool: CanvasTool, step: number): number {
  const list = tool === "highlighter" ? HIGHLIGHTER_SIZES : PEN_SIZES;
  return list[Math.min(step, list.length - 1)];
}

export interface ToolbarProps {
  tool: CanvasTool;
  onTool(t: CanvasTool): void;
  paper: PaperId;
  onPaper(p: PaperId): void;
  pattern: PatternId;
  onPattern(p: PatternId): void;
  colorSlot: number;
  onColorSlot(i: number): void;
  sizeStep: number;
  onSizeStep(i: number): void;
  penOnly: boolean;
  onPenOnly(v: boolean): void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo(): void;
  onRedo(): void;
}

const SWATCH: Record<PaperId, string> = { sepia: "#EBDDBF", white: "#FFFFFF", black: "#0B0B0C" };

function Icon({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const btn =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors disabled:opacity-35 disabled:cursor-not-allowed";

function ToolButton(props: {
  label: string;
  pressed?: boolean;
  onClick(): void;
  disabled?: boolean;
  expanded?: boolean;
  shortcut?: string;
  children: ReactNode;
}) {
  const { label, pressed, onClick, disabled, expanded, shortcut, children } = props;
  const on = pressed || expanded;
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed === undefined ? undefined : pressed}
      aria-expanded={expanded}
      aria-keyshortcuts={shortcut}
      title={shortcut ? `${label} (${shortcut})` : label}
      disabled={disabled}
      onClick={onClick}
      className={`${btn} ${on ? "bg-[#1C1C1C] text-white" : "text-[#BDBDBD] hover:bg-[#141414] hover:text-white"}`}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 hidden h-6 w-px shrink-0 bg-[#262626] sm:block" />;
}

type Panel = "style" | "paper" | null;

export function Toolbar(p: ToolbarProps) {
  const [panel, setPanel] = useState<Panel>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef(p);
  useEffect(() => {
    propsRef.current = p;
  });

  // Close popovers on outside press or Escape.
  useEffect(() => {
    if (!panel) return;
    const down = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setPanel(null);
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
        if (k === "p") cur.onTool("pen");
        else if (k === "h") cur.onTool("highlighter");
        else if (k === "e") cur.onTool("eraser");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const colorTool: CanvasTool = p.tool === "highlighter" ? "highlighter" : "pen";
  const colors = colorTool === "highlighter" ? HIGHLIGHTER_COLORS : penColors();
  const currentColor = colorFor(colorTool, p.paper, p.colorSlot);
  const toggle = (which: Exclude<Panel, null>) => setPanel((cur) => (cur === which ? null : which));
  const sizes = colorTool === "highlighter" ? HIGHLIGHTER_SIZES : PEN_SIZES;

  return (
    <div
      ref={rootRef}
      role="toolbar"
      aria-label="Drawing tools"
      className="relative flex max-w-full items-center gap-0 rounded-2xl sm:gap-0.5 border border-[#262626] bg-black p-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.7)]"
    >
      <ToolButton label="Pen" shortcut="P" pressed={p.tool === "pen"} onClick={() => p.onTool("pen")}>
        <Icon>
          <path d="M3 21c3-1 5-3 7-6l6-9 2 1-5 10c-2 3-5 4-10 4z" />
        </Icon>
      </ToolButton>
      <ToolButton label="Highlighter" shortcut="H" pressed={p.tool === "highlighter"} onClick={() => p.onTool("highlighter")}>
        <Icon>
          <path d="m9 11 6-6 4 4-6 6" />
          <path d="M9 11 5 15v4h4l4-4" />
        </Icon>
      </ToolButton>
      <ToolButton label="Eraser" shortcut="E" pressed={p.tool === "eraser"} onClick={() => p.onTool("eraser")}>
        <Icon>
          <path d="m7 21-4-4 11-11 6 6-8 9z" />
          <path d="M7 21h13" />
        </Icon>
      </ToolButton>
      <Divider />
      <ToolButton label="Undo" shortcut="Control+Z" disabled={!p.canUndo} onClick={p.onUndo}>
        <Icon>
          <path d="M9 14 4 9l5-5" />
          <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
        </Icon>
      </ToolButton>
      <ToolButton label="Redo" shortcut="Control+Shift+Z" disabled={!p.canRedo} onClick={p.onRedo}>
        <Icon>
          <path d="m15 14 5-5-5-5" />
          <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
        </Icon>
      </ToolButton>
      <Divider />

      <div className="relative">
        <button
          type="button"
          aria-label="Colour and size"
          aria-expanded={panel === "style"}
          aria-haspopup="dialog"
          disabled={p.tool === "eraser"}
          onClick={() => toggle("style")}
          className={`${btn} ${panel === "style" ? "bg-[#1C1C1C]" : "hover:bg-[#141414]"}`}
        >
          <span
            className="block h-6 w-6 rounded-full border-2 border-[#3A3A3A]"
            style={{ background: p.tool === "eraser" ? "#262626" : resolveColor(currentColor, p.paper) }}
          />
        </button>
        {panel === "style" && (
          <div
            role="dialog"
            aria-label="Colour and size"
            className="absolute bottom-full left-1/2 z-20 mb-2 flex -translate-x-1/2 flex-col gap-3 rounded-2xl border border-[#262626] bg-[#0A0A0A] p-3 shadow-[0_8px_30px_rgba(0,0,0,0.8)]"
          >
            <div role="group" aria-label="Colour" className="flex gap-1">
              {colors.map((c, i) => (
                <button
                  key={c + i}
                  type="button"
                  aria-label={`Colour ${i + 1}`}
                  aria-pressed={p.colorSlot === i}
                  onClick={() => p.onColorSlot(i)}
                  className="flex h-11 w-11 items-center justify-center rounded-full"
                >
                  <span
                    className="block h-7 w-7 rounded-full"
                    style={{
                      background: resolveColor(c, p.paper),
                      border: `2px solid ${p.colorSlot === i ? "#A78BFA" : "transparent"}`,
                      boxShadow: "inset 0 0 0 1px #3A3A3A",
                    }}
                  />
                </button>
              ))}
            </div>
            <div role="group" aria-label="Size" className="flex gap-1">
              {sizes.map((s, i) => {
                const label = colorTool === "highlighter" ? ["Small", "Medium", "Large"][i] : PEN_SIZE_LABELS[i];
                const pressed = Math.min(p.sizeStep, sizes.length - 1) === i;
                return (
                  <button
                    key={s}
                    type="button"
                    aria-label={label}
                    title={label}
                    aria-pressed={pressed}
                    onClick={() => p.onSizeStep(i)}
                    className={`flex h-11 min-w-11 flex-1 flex-col items-center justify-center gap-1 rounded-xl ${
                      pressed ? "bg-[#1C1C1C]" : "hover:bg-[#141414]"
                    }`}
                  >
                    {colorTool === "highlighter" ? (
                      <span className="block rounded-full" style={{ width: 8 + i * 6, height: 8 + i * 6, background: resolveColor(currentColor, p.paper) }} />
                    ) : (
                      <span
                        className="block w-7 rounded-full"
                        style={{ height: Math.max(1, s * 1.6), background: resolveColor(currentColor, p.paper), boxShadow: "0 0 0 0.5px #3A3A3A" }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="relative">
        <ToolButton label="Paper and pattern" expanded={panel === "paper"} onClick={() => toggle("paper")}>
          <Icon>
            <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
            <path d="M14 3v5h5M9 13h6M9 17h6" />
          </Icon>
        </ToolButton>
        {panel === "paper" && (
          <div
            role="dialog"
            aria-label="Paper and pattern"
            className="absolute bottom-full right-0 z-20 mb-2 flex w-60 flex-col gap-3 rounded-2xl border border-[#262626] bg-[#0A0A0A] p-3 shadow-[0_8px_30px_rgba(0,0,0,0.8)]"
          >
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
                        boxShadow: on
                          ? "inset 0 0 0 1px #3A3A3A, 0 0 0 2px #0A0A0A, 0 0 0 4px #A78BFA"
                          : "inset 0 0 0 1px #3A3A3A",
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
        )}
      </div>
      <Divider />
      <button
        type="button"
        aria-label="Pen only"
        aria-pressed={p.penOnly}
        title="Pen only: fingers scroll instead of drawing"
        onClick={() => p.onPenOnly(!p.penOnly)}
        className={`flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2.5 text-[13px] sm:px-3 font-medium ${
          p.penOnly ? "bg-[#A78BFA] text-[#0A0A0A]" : "text-[#BDBDBD] hover:bg-[#141414]"
        }`}
      >
        <Icon size={18}>
          <path d="M12 3a3 3 0 0 0-3 3v6l-2-1.5a1.7 1.7 0 0 0-2.3 2.4L9 20h8l2-6V9a2 2 0 0 0-4 0V6a3 3 0 0 0-3-3z" />
        </Icon>
        <span className="hidden sm:inline">Pen only</span>
      </button>
    </div>
  );
}
