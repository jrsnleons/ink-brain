import { describe, expect, it } from "vitest";
import { canRedo, canUndo, createHistory, pushHistory, redoHistory, undoHistory } from "./history";
import { distToSegment, hitStrokes, hitStrokesAlong } from "./erase";
import { simplifyPoints } from "./simplify";
import { dotPoints, gridLines, ruleYs } from "./pattern";
import { getOutline, hasRealPressure, lighten, resolveColor } from "./render";
import { PAPERS } from "@/lib/paper";
import type { InkPoint, Stroke } from "./types";

const pt = (x: number, y: number, pressure = 0.5): InkPoint => ({ x, y, pressure, t: 0 });
const stroke = (id: string, pts: InkPoint[], size = 4): Stroke => ({ id, tool: "pen", color: "#000", size, points: pts });

describe("history", () => {
  it("undoes and redoes", () => {
    let h = createHistory<number[]>([]);
    h = pushHistory(h, [1]);
    h = pushHistory(h, [1, 2]);
    expect(canUndo(h)).toBe(true);
    h = undoHistory(h);
    expect(h.present).toEqual([1]);
    expect(canRedo(h)).toBe(true);
    h = redoHistory(h);
    expect(h.present).toEqual([1, 2]);
  });
  it("clears redo on a new push and caps at the limit", () => {
    let h = createHistory(0);
    h = pushHistory(h, 1);
    h = undoHistory(h);
    h = pushHistory(h, 5);
    expect(canRedo(h)).toBe(false);
    let c = createHistory(0);
    for (let i = 1; i <= 250; i++) c = pushHistory(c, i);
    expect(c.past.length).toBe(200);
    expect(c.present).toBe(250);
  });
  it("is a no-op when nothing to undo/redo", () => {
    const h = createHistory(1);
    expect(undoHistory(h)).toBe(h);
    expect(redoHistory(h)).toBe(h);
  });
});

describe("erase", () => {
  it("point to segment distance", () => {
    expect(distToSegment(5, 3, 0, 0, 10, 0)).toBeCloseTo(3);
    expect(distToSegment(-4, 3, 0, 0, 10, 0)).toBeCloseTo(5);
    expect(distToSegment(1, 1, 2, 2, 2, 2)).toBeCloseTo(Math.SQRT2);
  });
  it("hits only strokes within the radius", () => {
    const a = stroke("a", [pt(0, 0), pt(100, 0)]);
    const b = stroke("b", [pt(0, 100), pt(100, 100)]);
    expect(hitStrokes([a, b], 50, 8)).toEqual(["a"]);
    expect(hitStrokes([a, b], 50, 50)).toEqual([]);
    expect(hitStrokes([a, b], 50, 8, 2)).toEqual([]);
  });
  it("sweeps along a fast move", () => {
    const a = stroke("a", [pt(50, -20), pt(50, 20)]);
    expect(hitStrokes([a], 0, 0)).toEqual([]);
    expect(hitStrokesAlong([a], 0, 0, 100, 0)).toEqual(["a"]);
  });
});

describe("simplify", () => {
  it("drops near points but keeps endpoints", () => {
    const pts = [pt(0, 0), pt(0.1, 0), pt(0.2, 0), pt(5, 0), pt(5.1, 0)];
    const out = simplifyPoints(pts, 0.5);
    expect(out[0]).toBe(pts[0]);
    expect(out[out.length - 1]).toBe(pts[4]);
    expect(out.length).toBe(3);
  });
});

describe("pattern geometry", () => {
  it("rules start at the top margin every 40", () => {
    const ys = ruleYs(1414);
    expect(ys[0]).toBe(120);
    expect(ys[1] - ys[0]).toBe(40);
    expect(ys[ys.length - 1]).toBeLessThan(1414);
  });
  it("dots and grid use 32 spacing", () => {
    const d = dotPoints(1000, 1414);
    expect(d[0]).toEqual([32, 32]);
    expect(d[1]).toEqual([64, 32]);
    const g = gridLines(1000, 1414);
    expect(g.xs[0]).toBe(32);
    expect(g.ys[1] - g.ys[0]).toBe(32);
  });
});

describe("render outline", () => {
  const line = (pressure: number): Stroke => ({
    id: "s",
    tool: "pen",
    color: "#000",
    size: 6,
    points: Array.from({ length: 20 }, (_, i) => pt(i * 5, 0, pressure)),
  });
  const width = (s: Stroke) => {
    const ys = getOutline(s).map((p) => p[1]);
    return Math.max(...ys) - Math.min(...ys);
  };
  it("detects real pressure", () => {
    expect(hasRealPressure([pt(0, 0), pt(1, 1)])).toBe(false);
    expect(hasRealPressure([pt(0, 0, 0.2)])).toBe(true);
  });
  it("higher pressure gives a wider line", () => {
    expect(width(line(0.9))).toBeGreaterThan(width(line(0.2)));
  });
  it("highlighter ignores pressure", () => {
    const h = (p: number): Stroke => ({ ...line(p), tool: "highlighter", size: 18 });
    expect(Math.abs(width(h(0.9)) - width(h(0.2)))).toBeLessThan(0.5);
  });
});

describe("resolveColor", () => {
  it("resolves the ink token to each paper's ink colour", () => {
    expect(resolveColor("ink", "sepia")).toBe(PAPERS.sepia.ink);
    expect(resolveColor("ink", "white")).toBe(PAPERS.white.ink);
    expect(resolveColor("ink", "black")).toBe(PAPERS.black.ink);
  });
  it("resolves the accent token to the paper accent", () => {
    expect(resolveColor("accent", "sepia")).toBe(PAPERS.sepia.accent);
    expect(resolveColor("accent", "black")).toBe(PAPERS.black.accent);
  });
  it("leaves literal colours alone on every paper", () => {
    for (const paper of ["sepia", "white", "black"] as const) {
      expect(resolveColor("#E5484D", paper)).toBe("#E5484D");
      expect(resolveColor("rgb(1, 2, 3)", paper)).toBe("rgb(1, 2, 3)");
    }
  });
  it("keeps default ink light on black paper and dark on sepia", () => {
    const lum = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
    };
    expect(lum(resolveColor("ink", "black"))).toBeGreaterThan(0.7);
    expect(lum(resolveColor("ink", "sepia"))).toBeLessThan(0.3);
  });
});

describe("lighten", () => {
  it("mixes toward white and ignores non-hex input", () => {
    expect(lighten("#000000", 0.5)).toBe("rgb(128, 128, 128)");
    expect(lighten("red", 0.5)).toBe("red");
  });
});
