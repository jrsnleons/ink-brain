import { describe, expect, it } from "vitest";
import { canRedo, canUndo, createHistory, pushHistory, redoHistory, undoHistory } from "./history";
import { distToSegment, hitStrokes, hitStrokesAlong } from "./erase";
import { simplifyForLevel, simplifyPoints } from "./simplify";
import { dotPoints, gridLines } from "./pattern";
import { SMOOTH_OPTIONS, getOutline, hasRealPressure, lighten, resolveColor, smoothLevelOf } from "./render";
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

describe("stroke smoothing", () => {
  const zig = (smooth?: 0 | 1 | 2 | 3): Stroke => ({
    id: "z",
    tool: "pen",
    color: "#000",
    size: 3,
    ...(smooth === undefined ? {} : { smooth }),
    points: [pt(0, 0), pt(20, 0), pt(20, 40), pt(40, 40), pt(40, 80), pt(60, 80)],
  });
  it("maps levels to rising streamline and smoothing, Medium being the old look", () => {
    const l = [0, 1, 2, 3] as const;
    for (let i = 1; i < 4; i++) {
      expect(SMOOTH_OPTIONS[l[i]].streamline).toBeGreaterThan(SMOOTH_OPTIONS[l[i - 1]].streamline);
      expect(SMOOTH_OPTIONS[l[i]].smoothing).toBeGreaterThan(SMOOTH_OPTIONS[l[i - 1]].smoothing);
    }
    expect(SMOOTH_OPTIONS[0].streamline).toBe(0);
    expect(SMOOTH_OPTIONS[2]).toEqual({ streamline: 0.4, smoothing: 0.5 });
  });
  it("a stroke without `smooth` renders exactly like Medium", () => {
    expect(smoothLevelOf(zig())).toBe(2);
    expect(getOutline(zig())).toEqual(getOutline(zig(2)));
    expect(getOutline(zig())).not.toEqual(getOutline(zig(0)));
  });
  it("Off hugs the captured path more closely than Strong", () => {
    const corner = (s: Stroke) => {
      const out = getOutline(s);
      // distance from the sharp corner (20,0) to the nearest outline point on the outside of the bend
      return Math.min(...out.map((p) => Math.hypot(p[0] - 20, p[1] - 0)));
    };
    expect(corner(zig(0))).toBeLessThan(corner(zig(3)));
  });
  it("Off keeps every point except exact duplicates; others keep the 0.5 thinning", () => {
    const dense = Array.from({ length: 50 }, (_, i) => pt(i * 0.2, 0));
    expect(simplifyForLevel(dense, 0).length).toBe(50);
    expect(simplifyForLevel(dense, 2).length).toBeLessThan(25);
    expect(simplifyForLevel(dense, 3)).toEqual(simplifyPoints(dense, 0.5));
    const dups = [pt(0, 0), pt(0.01, 0), pt(0.02, 0), pt(5, 0), pt(5.01, 0), pt(9, 0)];
    expect(simplifyForLevel(dups, 0).length).toBe(3);
  });
});

describe("pattern geometry", () => {
  it("dots and grid use 32 spacing", () => {
    const d = dotPoints(1000, 1414);
    expect(d[0]).toEqual([32, 32]);
    expect(d[1]).toEqual([64, 32]);
    const g = gridLines(1000, 1414);
    expect(g.xs[0]).toBe(32);
    expect(g.ys[1] - g.ys[0]).toBe(32);
    expect(dotPoints(1000, 4000, 1000, 1100)[0]).toEqual([32, 1024]);
    expect(gridLines(1000, 4000, 1000, 1100).ys[0]).toBe(1024);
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
