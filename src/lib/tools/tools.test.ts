import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_PRESETS,
  PRESET_COUNT,
  RANGES,
  formatWidth,
  posToWidth,
  snapWidth,
  stepFor,
  widthToMm,
  widthToPos,
  type ToolKind,
} from "./slider";
import {
  DEFAULT_TOOL_SETTINGS,
  STORAGE_KEY,
  loadSettings,
  sanitizeSettings,
  saveSettings,
  toolStyle,
  withColor,
  withCustomColor,
  withPreset,
  withSmoothing,
  withWidth,
} from "./settings";
import { eraserRadius, resolveMode } from "./stylus";

const KINDS: ToolKind[] = ["pen", "highlighter", "eraser"];

describe("slider mapping", () => {
  it("maps the ends of the range to the ends of the track", () => {
    for (const k of KINDS) {
      expect(widthToPos(k, RANGES[k].min)).toBeCloseTo(0, 9);
      expect(widthToPos(k, RANGES[k].max)).toBeCloseTo(1, 9);
      expect(posToWidth(k, 0)).toBe(RANGES[k].min);
      expect(posToWidth(k, 1)).toBe(RANGES[k].max);
    }
  });
  it("is logarithmic: the geometric middle is half way along", () => {
    for (const k of KINDS) {
      const mid = Math.sqrt(RANGES[k].min * RANGES[k].max);
      expect(widthToPos(k, mid)).toBeCloseTo(0.5, 6);
    }
    // The thin end gets more travel than the thick end: 0.6 -> 1.6 takes a bigger share than 5 -> 8.
    expect(widthToPos("pen", 1.6) - widthToPos("pen", 0.6)).toBeGreaterThan(widthToPos("pen", 8) - widthToPos("pen", 5));
  });
  it("round-trips every snapped value", () => {
    for (const k of KINDS) {
      for (let i = 0; i <= 200; i++) {
        const v = posToWidth(k, i / 200);
        expect(snapWidth(k, v)).toBe(v);
        expect(posToWidth(k, widthToPos(k, v))).toBeCloseTo(v, 1);
      }
    }
  });
  it("clamps positions and values", () => {
    expect(posToWidth("pen", -3)).toBe(0.6);
    expect(posToWidth("pen", 9)).toBe(8);
    expect(snapWidth("highlighter", 3)).toBe(8);
    expect(snapWidth("eraser", 500)).toBe(60);
  });
  it("snaps pens to 0.1 below 3 and 0.25 above, the rest to whole units", () => {
    expect(stepFor("pen", 1.6)).toBe(0.1);
    expect(stepFor("pen", 4)).toBe(0.25);
    expect(snapWidth("pen", 1.63)).toBe(1.6);
    expect(snapWidth("pen", 1.66)).toBe(1.7);
    expect(snapWidth("pen", 4.1)).toBe(4);
    expect(snapWidth("pen", 4.2)).toBe(4.25);
    expect(snapWidth("pen", 7.9)).toBe(8);
    expect(snapWidth("highlighter", 17.6)).toBe(18);
    expect(snapWidth("eraser", 18.4)).toBe(18);
  });
  it("only produces values on the step grid", () => {
    for (let i = 0; i <= 300; i++) {
      const v = posToWidth("pen", i / 300);
      const step = v < 3 ? 0.1 : 0.25;
      expect(Math.abs(v / step - Math.round(v / step))).toBeLessThan(1e-6);
    }
  });
  it("is monotonic", () => {
    for (const k of KINDS) {
      let last = 0;
      for (let i = 0; i <= 100; i++) {
        const v = posToWidth(k, i / 100);
        expect(v).toBeGreaterThanOrEqual(last);
        last = v;
      }
    }
  });
  it("has the spec's ranges and defaults", () => {
    expect(RANGES.pen).toEqual({ min: 0.6, max: 8, def: 1.6 });
    expect(RANGES.highlighter).toEqual({ min: 8, max: 48, def: 18 });
    expect(RANGES.eraser).toEqual({ min: 6, max: 60, def: 18 });
    expect(DEFAULT_PRESETS.pen).toEqual([0.8, 1.2, 1.6, 2.4, 3.5]);
    for (const k of KINDS) expect(DEFAULT_PRESETS[k]).toHaveLength(PRESET_COUNT);
  });
  it("formats widths", () => {
    expect(formatWidth(1.6)).toBe("1.6");
    expect(formatWidth(12)).toBe("12");
    expect(formatWidth(0.75)).toBe("0.75");
    expect(widthToMm(8)).toBeCloseTo(1.18, 1);
  });
});

describe("presets and per-tool memory", () => {
  it("withPreset replaces one dot, snapped, and leaves the rest", () => {
    const s = withPreset(DEFAULT_TOOL_SETTINGS, "pen", 2, 2.04);
    expect(s.presets.pen).toEqual([0.8, 1.2, 2, 2.4, 3.5]);
    expect(s.presets.highlighter).toEqual(DEFAULT_TOOL_SETTINGS.presets.highlighter);
    expect(DEFAULT_TOOL_SETTINGS.presets.pen[2]).toBe(1.6); // pure: the defaults are untouched
    expect(withPreset(DEFAULT_TOOL_SETTINGS, "pen", 9, 2)).toBe(DEFAULT_TOOL_SETTINGS);
  });
  it("each tool keeps its own width and colour", () => {
    let s = DEFAULT_TOOL_SETTINGS;
    s = withWidth(s, "pen", 4);
    s = withColor(s, "pen", "#E5484D");
    s = withWidth(s, "highlighter", 30);
    s = withColor(s, "highlighter", "#4ADE80");
    s = withWidth(s, "eraser", 40);
    expect(s.pen).toEqual({ width: 4, color: "#E5484D" });
    expect(s.highlighter).toEqual({ width: 30, color: "#4ADE80" });
    expect(s.eraser.width).toBe(40);
    // Switching tools reads each one back unchanged.
    expect(toolStyle("pen", s)).toEqual({ width: 4, color: "#E5484D" });
    expect(toolStyle("highlighter", s)).toEqual({ width: 30, color: "#4ADE80" });
    expect(toolStyle("eraser", s).width).toBe(40);
  });
  it("keeps the 'ink' token so paper switches stay readable, and rejects junk colours", () => {
    expect(DEFAULT_TOOL_SETTINGS.pen.color).toBe("ink");
    expect(withColor(DEFAULT_TOOL_SETTINGS, "pen", "accent").pen.color).toBe("accent");
    expect(withColor(DEFAULT_TOOL_SETTINGS, "pen", "url(x)")).toBe(DEFAULT_TOOL_SETTINGS);
  });
  it("remembers recent custom colours without duplicates", () => {
    let s = DEFAULT_TOOL_SETTINGS;
    for (const c of ["#111111", "#222222", "#111111", "#333333"]) s = withCustomColor(s, c);
    expect(s.customColors).toEqual(["#333333", "#111111", "#222222"]);
    expect(withCustomColor(s, "red")).toBe(s);
  });
  it("saves to and loads from storage", () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    let s = withWidth(DEFAULT_TOOL_SETTINGS, "pen", 3.2);
    s = { ...withPreset(s, "eraser", 0, 30), hand: "left", eraserMode: "area", penButton: "highlighter", autoHide: false };
    saveSettings(storage, s);
    expect(mem.has(STORAGE_KEY)).toBe(true);
    expect(loadSettings(storage)).toEqual(s);
  });
  it("survives broken or hostile storage", () => {
    const bad = { getItem: () => "{not json" };
    expect(loadSettings(bad)).toEqual(DEFAULT_TOOL_SETTINGS);
    const throws = {
      getItem: (): string => {
        throw new Error("blocked");
      },
      setItem: (): void => {
        throw new Error("blocked");
      },
    };
    expect(loadSettings(throws)).toEqual(DEFAULT_TOOL_SETTINGS);
    expect(() => saveSettings(throws, DEFAULT_TOOL_SETTINGS)).not.toThrow();
    expect(loadSettings(null)).toEqual(DEFAULT_TOOL_SETTINGS);
  });
  it("smoothing defaults to Off, persists and sanitises", () => {
    expect(DEFAULT_TOOL_SETTINGS.smoothing).toBe(0);
    expect(sanitizeSettings({}).smoothing).toBe(0);
    expect(sanitizeSettings({ smoothing: 7 }).smoothing).toBe(0);
    expect(sanitizeSettings({ smoothing: "2" }).smoothing).toBe(0);
    expect(sanitizeSettings({ smoothing: 3 }).smoothing).toBe(3);
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    saveSettings(storage, withSmoothing(DEFAULT_TOOL_SETTINGS, 1));
    expect(loadSettings(storage).smoothing).toBe(1);
    expect(withSmoothing(DEFAULT_TOOL_SETTINGS, 0)).toBe(DEFAULT_TOOL_SETTINGS);
  });
  it("sanitises out-of-range and wrong-typed fields", () => {
    const s = sanitizeSettings({
      pen: { width: 99, color: "javascript:1" },
      highlighter: { width: "x", color: "#ABCDEF" },
      eraser: { width: -4 },
      presets: { pen: [0.1, 50, "a"] },
      eraserMode: "weird",
      hand: "up",
      autoHide: "yes",
      penButton: "nuke",
      customColors: ["#123456", "nope", 5],
    });
    expect(s.pen).toEqual({ width: 8, color: "ink" });
    expect(s.highlighter).toEqual({ width: 18, color: "#ABCDEF" });
    expect(s.eraser.width).toBe(6);
    expect(s.presets.pen).toEqual([0.6, 8, 1.6, 2.4, 3.5]);
    expect(s.eraserMode).toBe("stroke");
    expect(s.hand).toBe("right");
    expect(s.autoHide).toBe(true);
    expect(s.penButton).toBe("eraser");
    expect(s.customColors).toEqual(["#123456"]);
  });
});

describe("stylus buttons", () => {
  const s = { penButton: "eraser" as const };
  const down = (over: Partial<{ pointerType: string; button: number; buttons: number }>) => ({ pointerType: "pen", button: 0, buttons: 1, ...over });
  it("uses the eraser end (buttons & 32 or button 5) whatever the setting", () => {
    expect(resolveMode(down({ buttons: 33 }), "pen", { penButton: "off" })).toEqual({ mode: "eraser", byButton: true });
    expect(resolveMode(down({ button: 5, buttons: 1 }), "highlighter", s).mode).toBe("eraser");
  });
  it("maps the barrel button by the setting", () => {
    expect(resolveMode(down({ buttons: 3 }), "pen", { penButton: "eraser" })).toEqual({ mode: "eraser", byButton: true });
    expect(resolveMode(down({ buttons: 3 }), "pen", { penButton: "highlighter" })).toEqual({ mode: "highlighter", byButton: true });
    expect(resolveMode(down({ buttons: 3 }), "pen", { penButton: "off" })).toEqual({ mode: "pen", byButton: false });
  });
  it("ignores the barrel bit on a mouse (right click) and uses the selected tool otherwise", () => {
    expect(resolveMode(down({ pointerType: "mouse", buttons: 3 }), "highlighter", s)).toEqual({ mode: "highlighter", byButton: false });
    expect(resolveMode(down({}), "eraser", s)).toEqual({ mode: "eraser", byButton: false });
    expect(resolveMode(down({}), "lasso", s).mode).toBe("pen");
  });
  it("sizes the eraser circle from the slider", () => {
    expect(eraserRadius({ eraser: { width: 40 }, eraserMode: "area" })).toBe(20);
    expect(eraserRadius({ eraser: { width: 6 }, eraserMode: "area" })).toBe(3);
    // Stroke mode keeps a comfortable minimum.
    expect(eraserRadius({ eraser: { width: 6 }, eraserMode: "stroke" })).toBe(12);
    expect(eraserRadius({ eraser: { width: 60 }, eraserMode: "stroke" })).toBe(30);
  });
});

beforeEach(() => undefined);
