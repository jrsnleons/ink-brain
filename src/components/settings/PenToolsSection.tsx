"use client";

import type { SmoothLevel } from "@/lib/ink/types";
import { useEffect, useRef, useState } from "react";
import { getToolSettings, setToolSettings, useToolSettings, type Hand, type PenButton } from "@/lib/tools/settings";

function Choice<T extends string>(props: { label: string; hint?: string; value: T; options: Array<{ id: T; label: string }>; onChange(v: T): void; testId: string }) {
  return (
    <div className="flex flex-col gap-1.5 py-1">
      <span className="text-sm font-medium">{props.label}</span>
      <div role="radiogroup" aria-label={props.label} data-testid={props.testId} className="flex gap-1 rounded-xl border border-border-soft bg-black p-1">
        {props.options.map((o) => {
          const on = o.id === props.value;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => props.onChange(o.id)}
              className={`h-11 flex-1 rounded-lg text-sm font-medium ${on ? "bg-[#1F1F1F] text-white" : "text-text-muted hover:text-white"}`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {props.hint && <span className="text-xs leading-[17px] text-text-muted">{props.hint}</span>}
    </div>
  );
}

function Switch(props: { label: string; hint: string; on: boolean; testId: string; onChange(v: boolean): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.on}
      data-testid={props.testId}
      onClick={() => props.onChange(!props.on)}
      className="flex min-h-12 w-full items-center gap-3.5 py-1 text-left"
    >
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium">{props.label}</span>
        <span className="text-xs leading-[17px] text-text-muted">{props.hint}</span>
      </span>
      <span aria-hidden="true" className={`flex h-[26px] w-11 shrink-0 items-center rounded-[13px] p-[3px] transition-colors ${props.on ? "justify-end bg-accent" : "justify-start bg-[#2A2A2A]"}`}>
        <span className="size-5 rounded-full bg-white" />
      </span>
    </button>
  );
}

interface Reading {
  pointerType: string;
  pressure: number;
  tiltX: number;
  tiltY: number;
  buttons: number;
  button: number;
  x: number;
  y: number;
}

function buttonsText(b: number): string {
  const names: string[] = [];
  if (b & 1) names.push("contact");
  if (b & 2) names.push("barrel");
  if (b & 4) names.push("middle");
  if (b & 32) names.push("eraser end");
  return names.length ? `${b} (${names.join(" + ")})` : `${b} (none)`;
}

/** A scratch box that shows what the pointer reports, so the owner can see what the MatePad and M-Pencil send. */
function PenTest() {
  const ref = useRef<HTMLDivElement>(null);
  const [r, setR] = useState<Reading | null>(null);
  const [down, setDown] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvas.current;
    if (c) {
      c.width = c.clientWidth * 2;
      c.height = c.clientHeight * 2;
    }
  }, []);

  const read = (e: React.PointerEvent): Reading => ({
    pointerType: e.pointerType,
    pressure: Math.round(e.pressure * 1000) / 1000,
    tiltX: e.tiltX,
    tiltY: e.tiltY,
    buttons: e.buttons,
    button: e.button,
    x: Math.round(e.nativeEvent.offsetX),
    y: Math.round(e.nativeEvent.offsetY),
  });
  const mark = (e: React.PointerEvent) => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx || e.buttons === 0) return;
    ctx.fillStyle = e.buttons & 32 ? "#FF9B93" : "#A78BFA";
    ctx.beginPath();
    ctx.arc(e.nativeEvent.offsetX * 2, e.nativeEvent.offsetY * 2, 2 + e.pressure * 8, 0, Math.PI * 2);
    ctx.fill();
  };
  const rows: Array<[string, string]> = r
    ? [
        ["pointerType", r.pointerType],
        ["pressure", String(r.pressure)],
        ["tiltX / tiltY", `${r.tiltX} / ${r.tiltY}`],
        ["buttons", buttonsText(r.buttons)],
        ["button", String(r.button)],
      ]
    : [];
  return (
    <div className="flex flex-col gap-2 pt-1">
      <span className="text-sm font-medium">Test your pen</span>
      <div
        ref={ref}
        data-testid="pen-test"
        className="relative h-36 touch-none select-none overflow-hidden rounded-xl border border-dashed border-[#3A3A3A] bg-black"
        onPointerDown={(e) => {
          setDown(true);
          setR(read(e));
          mark(e);
        }}
        onPointerMove={(e) => {
          setR(read(e));
          mark(e);
        }}
        onPointerUp={(e) => {
          setDown(false);
          setR(read(e));
        }}
        onPointerCancel={() => setDown(false)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas ref={canvas} className="absolute inset-0 size-full" aria-hidden="true" />
        {!r && <span className="absolute inset-0 flex items-center justify-center text-xs text-text-muted">Hover or write here with your pen</span>}
      </div>
      <dl data-testid="pen-test-readout" aria-live="off" className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-text-muted">{k}</dt>
            <dd className="m-0 tabular-nums" data-field={k}>
              {v}
            </dd>
          </div>
        ))}
      </dl>
      <p className="m-0 text-xs leading-[17px] text-text-muted">
        {down ? "Pen is touching." : "Press the pen button or use the eraser end and watch “buttons”. 32 means the eraser end, 2 the barrel button."}
      </p>
    </div>
  );
}

export function PenToolsSection() {
  const s = useToolSettings();
  const set = (patch: Parameters<typeof setToolSettings>[0]) => setToolSettings(patch);
  return (
    <section aria-labelledby="pen-title" className="flex flex-col gap-2 rounded-2xl border border-border-soft bg-surface px-[18px] py-4">
      <h2 id="pen-title" className="m-0 mb-1.5 font-serif text-lg font-semibold">
        Pen &amp; tools
      </h2>
      <Choice<Hand>
        label="Writing hand"
        hint="The toolbar sits on the other side, so your hand never covers it."
        value={s.hand}
        testId="setting-hand"
        options={[
          { id: "right", label: "Right" },
          { id: "left", label: "Left" },
        ]}
        onChange={(hand) => set({ ...getToolSettings(), hand })}
      />
      <Choice<PenButton>
        label="Pen button"
        hint="What the button on the side of the pencil does while you write."
        value={s.penButton}
        testId="setting-pen-button"
        options={[
          { id: "eraser", label: "Eraser" },
          { id: "highlighter", label: "Highlighter" },
          { id: "off", label: "Off" },
        ]}
        onChange={(penButton) => set({ ...getToolSettings(), penButton })}
      />
      <Choice<"0" | "1" | "2" | "3">
        label="Stroke smoothing"
        hint="Off keeps your strokes exactly as you write them. Higher levels tidy shaky lines. It applies to new strokes only; what you already wrote never changes."
        value={String(s.smoothing) as "0" | "1" | "2" | "3"}
        testId="setting-smoothing"
        options={[
          { id: "0", label: "Off" },
          { id: "1", label: "Light" },
          { id: "2", label: "Medium" },
          { id: "3", label: "Strong" },
        ]}
        onChange={(v) => set({ ...getToolSettings(), smoothing: Number(v) as SmoothLevel })}
      />
      <Switch
        label="Auto-hide toolbar while writing"
        hint="After a few seconds of writing the toolbar fades to a small handle."
        on={s.autoHide}
        testId="setting-auto-hide"
        onChange={(autoHide) => set({ ...getToolSettings(), autoHide })}
      />
      <Switch
        label="Two-finger tap to undo, three to redo"
        hint="A quick tap with two fingers undoes the last stroke. Three fingers bring it back."
        on={s.tapUndo}
        testId="setting-tap-undo"
        onChange={(tapUndo) => set({ ...getToolSettings(), tapUndo })}
      />
      <Switch
        label="Double-tap with a finger to undo"
        hint="Works when Pen only is on, so a finger never writes. Moving the page cancels it."
        on={s.doubleTapUndo}
        testId="setting-double-tap-undo"
        onChange={(doubleTapUndo) => set({ ...getToolSettings(), doubleTapUndo })}
      />
      <PenTest />
    </section>
  );
}
