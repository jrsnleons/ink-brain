// Pen, highlighter and eraser settings that survive restarts: width and colour per tool, presets, eraser
// mode, writing hand, pen button and auto-hide. A small external store so the toolbar, the canvases and the
// settings page share one source of truth without prop plumbing. Everything touching storage is try/catch.
import { useSyncExternalStore } from "react";
import type { SmoothLevel } from "@/lib/ink/types";
import { DEFAULT_PRESETS, PRESET_COUNT, RANGES, snapWidth, type ToolKind } from "./slider";

export const INK = "ink";
export const ACCENT = "accent";

export type EraserMode = "stroke" | "area";
export type Hand = "right" | "left";
export type PenButton = "eraser" | "highlighter" | "off";

export interface ToolPrefs {
  width: number;
  /** A colour token ("ink", "accent") or a #rrggbb literal. */
  color: string;
}

export interface ToolSettings {
  pen: ToolPrefs;
  highlighter: ToolPrefs;
  eraser: { width: number };
  presets: Record<ToolKind, number[]>;
  eraserMode: EraserMode;
  hand: Hand;
  autoHide: boolean;
  penButton: PenButton;
  /** Stroke smoothing for new strokes (0 Off .. 3 Strong). Each stroke stores its own level. */
  smoothing: SmoothLevel;
  /** Custom colours the person picked (most recent first, up to 6). */
  customColors: string[];
  /** Two-finger tap undoes, three-finger tap redoes. */
  tapUndo: boolean;
  /** With Pen only on, a one-finger double-tap undoes. */
  doubleTapUndo: boolean;
}

export const STORAGE_KEY = "inkbrain:tools:v1";

export const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  pen: { width: RANGES.pen.def, color: INK },
  highlighter: { width: RANGES.highlighter.def, color: "#FACC15" },
  eraser: { width: RANGES.eraser.def },
  presets: { pen: [...DEFAULT_PRESETS.pen], highlighter: [...DEFAULT_PRESETS.highlighter], eraser: [...DEFAULT_PRESETS.eraser] },
  eraserMode: "stroke",
  hand: "right",
  autoHide: true,
  penButton: "eraser",
  smoothing: 0,
  customColors: [],
  tapUndo: true,
  doubleTapUndo: true,
};

/** The pen swatches (slots 0 and 1 are tokens that follow the paper). */
export const PEN_COLORS = [INK, ACCENT, "#E5484D", "#3B82F6", "#22A06B", "#E08A00"] as const;
export const HIGHLIGHTER_COLORS = ["#FACC15", "#4ADE80", "#F472B6", "#60A5FA", "#FB923C"] as const;

const HEX = /^#[0-9a-f]{6}$/i;
export const isColor = (v: unknown): v is string => typeof v === "string" && (v === INK || v === ACCENT || HEX.test(v));

function num(v: unknown, fallback: number, kind: ToolKind): number {
  return typeof v === "number" && Number.isFinite(v) ? snapWidth(kind, v) : fallback;
}

function clone(s: ToolSettings): ToolSettings {
  return {
    ...s,
    pen: { ...s.pen },
    highlighter: { ...s.highlighter },
    eraser: { ...s.eraser },
    presets: { pen: [...s.presets.pen], highlighter: [...s.presets.highlighter], eraser: [...s.presets.eraser] },
    customColors: [...s.customColors],
  };
}

/** Turn whatever was stored into valid settings (unknown or broken fields fall back to the defaults). */
export function sanitizeSettings(raw: unknown): ToolSettings {
  const d = DEFAULT_TOOL_SETTINGS;
  if (!raw || typeof raw !== "object") return clone(d);
  const o = raw as Record<string, unknown>;
  const prefs = (x: unknown, kind: "pen" | "highlighter"): ToolPrefs => {
    const q = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    return { width: num(q.width, d[kind].width, kind), color: isColor(q.color) ? q.color : d[kind].color };
  };
  const er = (o.eraser && typeof o.eraser === "object" ? o.eraser : {}) as Record<string, unknown>;
  const pr = (o.presets && typeof o.presets === "object" ? o.presets : {}) as Record<string, unknown>;
  const presets = (kind: ToolKind): number[] => {
    const arr = pr[kind];
    if (!Array.isArray(arr)) return [...d.presets[kind]];
    const out = arr.slice(0, PRESET_COUNT).map((v, i) => num(v, d.presets[kind][i], kind));
    while (out.length < PRESET_COUNT) out.push(d.presets[kind][out.length]);
    return out;
  };
  return {
    pen: prefs(o.pen, "pen"),
    highlighter: prefs(o.highlighter, "highlighter"),
    eraser: { width: num(er.width, d.eraser.width, "eraser") },
    presets: { pen: presets("pen"), highlighter: presets("highlighter"), eraser: presets("eraser") },
    eraserMode: o.eraserMode === "area" ? "area" : "stroke",
    hand: o.hand === "left" ? "left" : "right",
    autoHide: typeof o.autoHide === "boolean" ? o.autoHide : d.autoHide,
    penButton: o.penButton === "highlighter" || o.penButton === "off" || o.penButton === "eraser" ? o.penButton : d.penButton,
    smoothing: o.smoothing === 0 || o.smoothing === 1 || o.smoothing === 2 || o.smoothing === 3 ? o.smoothing : d.smoothing,
    customColors: Array.isArray(o.customColors)
      ? o.customColors.filter((c): c is string => typeof c === "string" && HEX.test(c)).slice(0, 6)
      : [],
    tapUndo: typeof o.tapUndo === "boolean" ? o.tapUndo : d.tapUndo,
    doubleTapUndo: typeof o.doubleTapUndo === "boolean" ? o.doubleTapUndo : d.doubleTapUndo,
  };
}

export function loadSettings(storage: Pick<Storage, "getItem"> | null): ToolSettings {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    return raw ? sanitizeSettings(JSON.parse(raw)) : clone(DEFAULT_TOOL_SETTINGS);
  } catch {
    return clone(DEFAULT_TOOL_SETTINGS);
  }
}

export function saveSettings(storage: Pick<Storage, "setItem"> | null, s: ToolSettings): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* private mode or blocked storage: the settings just are not remembered */
  }
}

/** Replace the preset at `index` with `width` (clamped and snapped). Pure. */
export function withPreset(s: ToolSettings, kind: ToolKind, index: number, width: number): ToolSettings {
  if (index < 0 || index >= PRESET_COUNT) return s;
  const list = [...s.presets[kind]];
  list[index] = snapWidth(kind, width);
  return { ...s, presets: { ...s.presets, [kind]: list } };
}

/** Set one tool's width. Other tools keep theirs (per-tool memory). Pure. */
export function withWidth(s: ToolSettings, kind: ToolKind, width: number): ToolSettings {
  const w = snapWidth(kind, width);
  if (kind === "eraser") return { ...s, eraser: { width: w } };
  return { ...s, [kind]: { ...s[kind], width: w } };
}

/** Set one tool's colour (pen or highlighter). Pure. */
export function withColor(s: ToolSettings, kind: "pen" | "highlighter", color: string): ToolSettings {
  if (!isColor(color)) return s;
  return { ...s, [kind]: { ...s[kind], color } };
}

/** Set the stroke smoothing level for new strokes. Pure. */
export function withSmoothing(s: ToolSettings, level: SmoothLevel): ToolSettings {
  return s.smoothing === level ? s : { ...s, smoothing: level };
}

export function withCustomColor(s: ToolSettings, color: string): ToolSettings {
  if (!HEX.test(color)) return s;
  const c = color.toLowerCase();
  return { ...s, customColors: [c, ...s.customColors.filter((x) => x !== c)].slice(0, 6) };
}

// ---------------------------------------------------------------------------
// The shared store
// ---------------------------------------------------------------------------
let state: ToolSettings = clone(DEFAULT_TOOL_SETTINGS);
let loaded = false;
let version = 0;
const listeners = new Set<() => void>();

function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function ensureLoaded(): void {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  state = loadSettings(browserStorage());
}

export function getToolSettings(): ToolSettings {
  ensureLoaded();
  return state;
}

/** Bumps on every change (handy as a re-render key for callers that still use the old slot/step props). */
export function getToolSettingsVersion(): number {
  return version;
}

export function setToolSettings(next: ToolSettings | ((s: ToolSettings) => ToolSettings)): void {
  ensureLoaded();
  const value = typeof next === "function" ? next(state) : next;
  if (value === state) return;
  state = value;
  version++;
  saveSettings(browserStorage(), state);
  listeners.forEach((l) => l());
}

export function subscribeToolSettings(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Test helper: forget what was loaded so the next read hits storage again. */
export function resetToolSettingsForTests(): void {
  loaded = false;
  state = clone(DEFAULT_TOOL_SETTINGS);
  version = 0;
}

export function useToolSettings(): ToolSettings {
  return useSyncExternalStore(subscribeToolSettings, getToolSettings, () => DEFAULT_TOOL_SETTINGS);
}

/** The colour and width to draw with for a tool (the eraser has no colour; it falls back to the pen's). */
export function toolStyle(tool: ToolKind, s: ToolSettings = getToolSettings()): { color: string; width: number } {
  if (tool === "highlighter") return s.highlighter;
  if (tool === "eraser") return { color: s.pen.color, width: s.eraser.width };
  return s.pen;
}

// ---------------------------------------------------------------------------
// Live pen activity (for auto-hide). Not persisted.
// ---------------------------------------------------------------------------
export interface PenActivity {
  /** A stroke is in progress. */
  drawing: boolean;
  /** Bumps each time a pen touch starts, so a listener can restart its timers. */
  strokes: number;
  /** Bumps when the pen hovers or lifts within reach of the toolbar edge. */
  nearToolbar: number;
}

let activity: PenActivity = { drawing: false, strokes: 0, nearToolbar: 0 };
const activityListeners = new Set<() => void>();

export function getPenActivity(): PenActivity {
  return activity;
}
export function setPenActivity(patch: Partial<PenActivity>): void {
  activity = { ...activity, ...patch };
  activityListeners.forEach((l) => l());
}
export function subscribePenActivity(fn: () => void): () => void {
  activityListeners.add(fn);
  return () => activityListeners.delete(fn);
}
