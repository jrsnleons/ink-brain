"use client";

import { useEffect, useRef, useState } from "react";
import { PAPERS, type PaperId } from "@/lib/paper";
import { drawStroke, resolveColor } from "@/lib/ink/render";
import type { InkPoint, SmoothLevel } from "@/lib/ink/types";
import { HIGHLIGHTER_COLORS, PEN_COLORS, type EraserMode, type ToolSettings } from "@/lib/tools/settings";
import {
  RANGES,
  formatWidth,
  posToWidth,
  snapWidth,
  stepFor,
  widthToMm,
  widthToPos,
  type ToolKind,
} from "@/lib/tools/slider";

const THUMB = 32;

/** The one thing every picker shares: a label row. */
function Label({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between text-xs font-medium text-[#9A9A9A]">
      <span>{children}</span>
      {right}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Live preview: an S-curve drawn with the real renderer at the real on-screen width.
// ---------------------------------------------------------------------------
export function PreviewSwatch({
  kind,
  width,
  color,
  paper,
  unit,
  mode,
  smooth,
}: {
  kind: ToolKind;
  width: number;
  color: string;
  paper: PaperId;
  /** On-screen px per page unit at the current zoom. */
  unit: number;
  mode: EraserMode;
  /** Smoothing level the sample stroke is drawn with. */
  smooth?: SmoothLevel;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = c.clientWidth || 240;
    const cssH = 56;
    c.width = Math.round(cssW * dpr);
    c.height = Math.round(cssH * dpr);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PAPERS[paper].page;
    ctx.fillRect(0, 0, c.width, c.height);
    const k = Math.max(0.05, unit) * dpr; // page units to backing-store px
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const toPage = (px: number) => (px * dpr) / k;
    const pts: InkPoint[] = [];
    const n = 48;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push({ x: toPage(18 + t * (cssW - 36)), y: toPage(cssH / 2 + Math.sin(t * Math.PI * 2) * cssH * 0.26), pressure: 0.5001, t: i * 8 });
    }
    if (kind === "eraser") {
      // A faint scribble with the eraser circle on it, at its real size.
      drawStroke(ctx, { id: "p", tool: "pen", color: "ink", size: 1.6, points: pts }, { paper });
      const r = Math.min(26, Math.max(3, (width * unit) / 2));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cx = cssW * 0.5;
      const cy = cssH / 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = PAPERS[paper].accent;
      ctx.globalAlpha = 0.15;
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = PAPERS[paper].accent;
      if (mode === "area") ctx.setLineDash([4, 3]);
      ctx.stroke();
      return;
    }
    drawStroke(ctx, { id: "p", tool: kind, color, size: width, smooth, points: pts }, { paper });
  }, [kind, width, color, paper, unit, mode, smooth]);
  return (
    <canvas
      ref={ref}
      data-testid="width-preview"
      aria-hidden="true"
      className="block h-14 w-full rounded-xl border border-[#262626]"
    />
  );
}

// ---------------------------------------------------------------------------
// Slider (pointer events: finger, pen and mouse all work; tapping the track jumps)
// ---------------------------------------------------------------------------
export function WidthSlider({ kind, value, onChange }: { kind: ToolKind; value: number; onChange(v: number): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const pos = widthToPos(kind, value);

  const setFrom = (clientX: number) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const span = Math.max(1, r.width - THUMB);
    onChange(posToWidth(kind, (clientX - r.left - THUMB / 2) / span));
  };

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={`${kind === "eraser" ? "Eraser size" : kind === "highlighter" ? "Highlighter thickness" : "Pen thickness"}`}
      aria-valuemin={RANGES[kind].min}
      aria-valuemax={RANGES[kind].max}
      aria-valuenow={value}
      aria-valuetext={`${formatWidth(value)} units`}
      data-testid="width-slider"
      className="relative h-11 w-full cursor-pointer touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA] rounded-xl"
      onPointerDown={(e) => {
        dragging.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* synthetic pointer */
        }
        setFrom(e.clientX);
      }}
      onPointerMove={(e) => {
        if (dragging.current) setFrom(e.clientX);
      }}
      onPointerUp={(e) => {
        dragging.current = false;
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
      onKeyDown={(e) => {
        const step = stepFor(kind, value);
        let next: number | null = null;
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = value - step;
        else if (e.key === "ArrowRight" || e.key === "ArrowUp") next = value + step;
        else if (e.key === "Home") next = RANGES[kind].min;
        else if (e.key === "End") next = RANGES[kind].max;
        if (next === null) return;
        e.preventDefault();
        onChange(snapWidth(kind, next));
      }}
    >
      <div className="absolute left-4 right-4 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[#2A2A2A]" />
      <div className="absolute left-4 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[#A78BFA]" style={{ width: `calc((100% - ${THUMB}px) * ${pos})` }} />
      <div
        className="absolute top-1/2 -translate-y-1/2 rounded-full border-2 border-[#A78BFA] bg-white shadow-[0_2px_8px_rgba(0,0,0,0.6)]"
        style={{ width: THUMB, height: THUMB, left: `calc((100% - ${THUMB}px) * ${pos})` }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Presets: tap to apply, press and hold to save the current width into the dot
// ---------------------------------------------------------------------------
function PresetButton({
  kind,
  value,
  active,
  color,
  paper,
  onApply,
  onSave,
}: {
  kind: ToolKind;
  value: number;
  active: boolean;
  color: string;
  paper: PaperId;
  onApply(): void;
  onSave(): void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const [flash, setFlash] = useState(false);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);
  // Dot size follows the slider position, so thin and thick presets look clearly different.
  const d = 4 + 20 * widthToPos(kind, value);
  return (
    <button
      type="button"
      aria-label={`Preset ${formatWidth(value)}. Hold to save the current ${kind === "eraser" ? "size" : "thickness"} here`}
      aria-pressed={active}
      data-testid="width-preset"
      data-value={value}
      onPointerDown={() => {
        fired.current = false;
        clear();
        timer.current = setTimeout(() => {
          fired.current = true;
          onSave();
          setFlash(true);
          setTimeout(() => setFlash(false), 900);
        }, 550);
      }}
      onPointerUp={clear}
      onPointerLeave={clear}
      onPointerCancel={clear}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (fired.current) {
          fired.current = false;
          return;
        }
        onApply();
      }}
      className={`flex h-11 min-w-0 flex-1 touch-manipulation select-none flex-col items-center justify-center gap-0.5 rounded-xl ${
        active ? "bg-[#1C1C1C] ring-1 ring-[#A78BFA]" : "hover:bg-[#141414]"
      }`}
    >
      {kind === "eraser" ? (
        <span className="block rounded-full border border-[#9A9A9A]" style={{ width: d, height: d }} />
      ) : (
        <span className="block rounded-full" style={{ width: d, height: d, background: resolveColor(color, paper), boxShadow: "0 0 0 1px #3A3A3A" }} />
      )}
      <span className="text-[10px] tabular-nums text-[#9A9A9A]">{flash ? "Saved" : formatWidth(value)}</span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Colours: six swatches (tokens follow the paper), custom picker
// ---------------------------------------------------------------------------
export function ColorRow({
  kind,
  current,
  paper,
  custom,
  onPick,
  onCustom,
}: {
  kind: "pen" | "highlighter";
  current: string;
  paper: PaperId;
  custom: string[];
  onPick(c: string): void;
  onCustom(c: string): void;
}) {
  const list: readonly string[] = kind === "highlighter" ? HIGHLIGHTER_COLORS : PEN_COLORS;
  const names: Record<string, string> = { ink: "Ink", accent: "Accent" };
  const swatch = (c: string, label: string, key: string) => (
    <button
      key={key}
      type="button"
      aria-label={label}
      aria-pressed={current.toLowerCase() === c.toLowerCase()}
      data-testid="colour-swatch"
      data-colour={c}
      onClick={() => onPick(c)}
      className="flex h-11 min-w-0 flex-1 items-center justify-center rounded-full"
    >
      <span
        className="block size-8 rounded-full"
        style={{
          background: resolveColor(c, paper),
          border: `2px solid ${current.toLowerCase() === c.toLowerCase() ? "#A78BFA" : "transparent"}`,
          boxShadow: "inset 0 0 0 1px #3A3A3A",
        }}
      />
    </button>
  );
  return (
    <div className="flex flex-col gap-1">
      <div role="group" aria-label="Colour" className="flex">
        {list.map((c, i) => swatch(c, names[c] ? `${names[c]} colour` : `Colour ${i + 1}`, c))}
        <label className="relative flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-full" title="Custom colour">
          <span
            className="flex size-8 items-center justify-center rounded-full border border-dashed border-[#5A5A5A] text-lg leading-none text-[#BDBDBD]"
            aria-hidden="true"
          >
            +
          </span>
          <input
            type="color"
            aria-label="Custom colour"
            data-testid="custom-colour"
            value={/^#[0-9a-f]{6}$/i.test(current) ? current : "#3B82F6"}
            onChange={(e) => onCustom(e.target.value)}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </label>
      </div>
      {custom.length > 0 && (
        <div role="group" aria-label="Recent custom colours" className="flex">
          {custom.map((c) => swatch(c, `Custom colour ${c}`, `custom-${c}`))}
          {Array.from({ length: Math.max(0, 7 - custom.length) }, (_, i) => (
            <span key={i} className="min-w-0 flex-1" />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Smoothing: Off keeps strokes as written, the others progressively tidy the line
// ---------------------------------------------------------------------------
export const SMOOTH_LABELS: ReadonlyArray<{ level: SmoothLevel; label: string }> = [
  { level: 0, label: "Off" },
  { level: 1, label: "Light" },
  { level: 2, label: "Medium" },
  { level: 3, label: "Strong" },
];

export function SmoothingControl({ value, onChange }: { value: SmoothLevel; onChange(v: SmoothLevel): void }) {
  return (
    <div className="flex flex-col gap-1">
      <Label>Smoothing</Label>
      <div role="radiogroup" aria-label="Stroke smoothing" data-testid="smoothing-control" className="flex gap-1 rounded-xl border border-[#262626] bg-black p-1">
        {SMOOTH_LABELS.map(({ level, label }) => {
          const on = value === level;
          return (
            <button
              key={level}
              type="button"
              role="radio"
              aria-checked={on}
              data-testid={`smoothing-${level}`}
              onClick={() => onChange(level)}
              className={`h-11 min-w-0 flex-1 rounded-lg text-xs font-medium ${on ? "bg-[#2E2E33] text-white ring-1 ring-[#A78BFA]" : "text-[#9A9A9A] hover:text-white"}`}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The popover body
// ---------------------------------------------------------------------------
export interface ToolPopoverProps {
  kind: ToolKind;
  settings: ToolSettings;
  paper: PaperId;
  unit: number;
  onWidth(v: number): void;
  onSavePreset(index: number): void;
  onColor(c: string): void;
  onCustomColor(c: string): void;
  onEraserMode(m: EraserMode): void;
  onSmoothing(v: SmoothLevel): void;
}

export function ToolPopover(p: ToolPopoverProps) {
  const { kind, settings, paper } = p;
  const width = kind === "eraser" ? settings.eraser.width : settings[kind].width;
  const color = kind === "eraser" ? settings.pen.color : settings[kind].color;
  const title = kind === "pen" ? "Pen" : kind === "highlighter" ? "Highlighter" : "Eraser";
  const sub = kind === "eraser" ? "Size" : "Thickness";
  return (
    <div className="flex flex-col gap-3">
      {kind === "eraser" && (
        <div role="radiogroup" aria-label="Eraser mode" className="flex gap-1 rounded-xl border border-[#262626] bg-black p-1">
          {(["stroke", "area"] as const).map((m) => {
            const on = settings.eraserMode === m;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={on}
                data-testid={`eraser-mode-${m}`}
                onClick={() => p.onEraserMode(m)}
                className={`h-11 flex-1 rounded-lg text-sm font-medium ${on ? "bg-[#2E2E33] text-white ring-1 ring-[#A78BFA]" : "text-[#9A9A9A] hover:text-white"}`}
              >
                {m === "stroke" ? "Stroke" : "Area"}
              </button>
            );
          })}
        </div>
      )}
      {kind === "eraser" && (
        <p className="m-0 -mt-1 text-xs leading-[17px] text-[#9A9A9A]">
          {settings.eraserMode === "stroke" ? "Removes the whole line you touch." : "Rubs out only the part under the circle."}
        </p>
      )}
      <PreviewSwatch kind={kind} width={width} color={color} paper={paper} unit={p.unit} mode={settings.eraserMode} smooth={settings.smoothing} />
      <div className="flex flex-col gap-0.5">
        <Label
          right={
            <span className="tabular-nums text-[#EDEDED]" data-testid="width-value">
              {formatWidth(width)}
              {kind === "pen" ? <span className="text-[#9A9A9A]"> · {widthToMm(width)} mm</span> : null}
            </span>
          }
        >
          {title} {sub.toLowerCase()}
        </Label>
        <WidthSlider kind={kind} value={width} onChange={p.onWidth} />
      </div>
      {kind !== "eraser" && <SmoothingControl value={settings.smoothing} onChange={p.onSmoothing} />}
      <div role="group" aria-label="Presets" className="flex gap-1">
        {settings.presets[kind].map((v, i) => (
          <PresetButton
            key={i}
            kind={kind}
            value={v}
            active={Math.abs(v - width) < 0.001}
            color={color}
            paper={paper}
            onApply={() => p.onWidth(v)}
            onSave={() => p.onSavePreset(i)}
          />
        ))}
      </div>
      {kind !== "eraser" && (
        <ColorRow kind={kind} current={color} paper={paper} custom={settings.customColors} onPick={p.onColor} onCustom={p.onCustomColor} />
      )}
    </div>
  );
}
