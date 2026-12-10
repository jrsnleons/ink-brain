import { describe, expect, it } from "vitest";
import { cutPointsByCircle, eraseAreaAlong, eraseAreaAt } from "./erase";
import { cloneStrokes, deleteStrokes, insideFraction, pointInPolygon, polygonArea, recolorStrokes, selectStrokesInLasso, selectionBounds, translateStrokes } from "./lasso";
import type { InkPoint, Stroke } from "./types";

const pt = (x: number, y: number, pressure = 0.5, t = 0): InkPoint => ({ x, y, pressure, t });
const line = (id: string, x0: number, x1: number, y = 0, n = 11, size = 2): Stroke => ({
  id,
  tool: "pen",
  color: "ink",
  size,
  points: Array.from({ length: n }, (_, i) => pt(x0 + ((x1 - x0) * i) / (n - 1), y, 0.5, i * 10)),
});
let counter = 0;
const ids = () => `new-${++counter}`;

describe("cutPointsByCircle", () => {
  it("splits a line crossing the circle into two cut exactly at the edge", () => {
    const runs = cutPointsByCircle(line("a", 0, 100).points, 50, 0, 10);
    expect(runs).toHaveLength(2);
    expect(runs[0][runs[0].length - 1].x).toBeCloseTo(40, 6);
    expect(runs[1][0].x).toBeCloseTo(60, 6);
    expect(runs[1][runs[1].length - 1].x).toBeCloseTo(100, 6);
  });
  it("cuts a segment longer than the circle (sparse points)", () => {
    const runs = cutPointsByCircle([pt(0, 0), pt(100, 0)], 50, 3, 10);
    expect(runs).toHaveLength(2);
    expect(runs[0][1].x).toBeCloseTo(50 - Math.sqrt(100 - 9), 6);
  });
  it("interpolates pressure and time at the cut", () => {
    const runs = cutPointsByCircle([pt(0, 0, 0.2, 0), pt(100, 0, 0.8, 100)], 50, 0, 10);
    expect(runs[0][1].pressure).toBeCloseTo(0.2 + 0.6 * 0.4, 6);
    expect(runs[0][1].t).toBe(40);
  });
  it("returns the points unchanged when the circle misses, nothing when it covers all", () => {
    expect(cutPointsByCircle(line("a", 0, 100).points, 50, 40, 10)).toHaveLength(1);
    expect(cutPointsByCircle(line("a", 45, 55).points, 50, 0, 20)).toEqual([]);
  });
  it("trims one end without splitting", () => {
    const runs = cutPointsByCircle(line("a", 0, 100).points, 0, 0, 15);
    expect(runs).toHaveLength(1);
    expect(runs[0][0].x).toBeCloseTo(15, 6);
  });
});

describe("eraseAreaAt", () => {
  it("splits one stroke into two with distinct ids and the same style", () => {
    const s = line("a", 0, 100);
    s.color = "#E5484D";
    s.video_time_s = 12;
    const res = eraseAreaAt([s], 50, 0, 10, ids);
    expect(res.changed).toBe(true);
    expect(res.strokes).toHaveLength(2);
    expect(res.strokes[0].id).toBe("a");
    expect(res.strokes[1].id).toMatch(/^new-/);
    for (const piece of res.strokes) {
      expect(piece.color).toBe("#E5484D");
      expect(piece.size).toBe(2);
      expect(piece.video_time_s).toBe(12);
    }
    const maxLeft = Math.max(...res.strokes[0].points.map((p) => p.x));
    const minRight = Math.min(...res.strokes[1].points.map((p) => p.x));
    expect(maxLeft).toBeCloseTo(40, 6);
    expect(minRight).toBeCloseTo(60, 6);
  });
  it("leaves untouched strokes as the same objects and keeps order", () => {
    const a = line("a", 0, 100, 0);
    const b = line("b", 0, 100, 200);
    const c = line("c", 0, 100, 400);
    const res = eraseAreaAt([a, b, c], 50, 200, 8, ids);
    expect(res.strokes[0]).toBe(a);
    expect(res.strokes[res.strokes.length - 1]).toBe(c);
    expect(res.strokes.map((s) => s.id.slice(0, 1))).toEqual(["a", "b", "n", "c"]);
  });
  it("removes a stroke that is wiped out and reports no change on a miss", () => {
    expect(eraseAreaAt([line("a", 48, 52)], 50, 0, 10, ids).strokes).toEqual([]);
    const strokes = [line("a", 0, 100)];
    const miss = eraseAreaAt(strokes, 50, 80, 10, ids);
    expect(miss.changed).toBe(false);
    expect(miss.strokes).toBe(strokes);
  });
  it("does nothing when only the stroke's width is touched, not its centre line", () => {
    const strokes = [line("a", 0, 100, 0, 11, 30)];
    // 12 units from the centre line: inside the 15-unit half width but outside the eraser circle (r 4).
    expect(eraseAreaAt(strokes, 50, 12, 4, ids).changed).toBe(false);
  });
  it("drops crumbs shorter than the minimum piece", () => {
    const res = eraseAreaAt([line("a", 0, 100)], 10, 0, 9.8, ids);
    expect(res.strokes).toHaveLength(1);
    expect(res.strokes[0].points[0].x).toBeCloseTo(19.8, 6);
  });
  it("works on a single-point dot", () => {
    const dot: Stroke = { id: "d", tool: "pen", color: "ink", size: 3, points: [pt(5, 5)] };
    expect(eraseAreaAt([dot], 5, 5, 4, ids).strokes).toEqual([]);
    expect(eraseAreaAt([dot], 50, 50, 4, ids).changed).toBe(false);
  });
});

describe("eraseAreaAlong", () => {
  it("a fast drag across the stroke still cuts it, with no gap left", () => {
    const res = eraseAreaAlong([line("a", 0, 200, 0, 5)], 90, -30, 110, 30, 6, ids);
    expect(res.changed).toBe(true);
    expect(res.strokes).toHaveLength(2);
  });
  it("erases a long run when dragged along the stroke", () => {
    const res = eraseAreaAlong([line("a", 0, 200)], 40, 0, 160, 0, 6, ids);
    expect(res.strokes).toHaveLength(2);
    const [l, r] = res.strokes;
    expect(Math.max(...l.points.map((p) => p.x))).toBeLessThanOrEqual(35);
    expect(Math.min(...r.points.map((p) => p.x))).toBeGreaterThanOrEqual(165);
  });
});

describe("lasso", () => {
  const square: Array<[number, number]> = [
    [0, 0],
    [100, 0],
    [100, 100],
    [0, 100],
  ];
  it("tests points against a polygon", () => {
    expect(pointInPolygon(50, 50, square)).toBe(true);
    expect(pointInPolygon(150, 50, square)).toBe(false);
    expect(pointInPolygon(-1, 50, square)).toBe(false);
    const concave: Array<[number, number]> = [[0, 0], [100, 0], [100, 100], [50, 40], [0, 100]];
    expect(pointInPolygon(50, 80, concave)).toBe(false);
    expect(pointInPolygon(20, 20, concave)).toBe(true);
  });
  it("selects strokes whose points are mostly inside", () => {
    const inside = line("in", 10, 90, 50);
    const outside = line("out", 200, 300, 50);
    const mostly = line("mostly", 20, 120, 50); // 80% inside
    const partly = line("partly", 60, 260, 50); // 20% inside
    expect(selectStrokesInLasso([inside, outside, mostly, partly], square).sort()).toEqual(["in", "mostly"]);
    expect(insideFraction(inside, square)).toBe(1);
    expect(insideFraction(outside, square)).toBe(0);
  });
  it("ignores loops that are too small or not closed shapes", () => {
    const s = line("a", 0, 5, 0);
    expect(selectStrokesInLasso([s], [[0, 0], [1, 0]])).toEqual([]);
    expect(selectStrokesInLasso([s], [[0, 0], [2, 0], [2, 2]])).toEqual([]);
    expect(polygonArea(square)).toBe(10000);
  });
  it("moves, recolours, deletes and copies only the selection", () => {
    const a = line("a", 0, 10);
    const b = line("b", 50, 60);
    const sel = new Set(["a"]);
    const moved = translateStrokes([a, b], sel, 5, -3);
    expect(moved[0].points[0]).toMatchObject({ x: 5, y: -3 });
    expect(moved[1]).toBe(b);
    expect(translateStrokes([a, b], sel, 0, 0)).toEqual([a, b]);
    expect(recolorStrokes([a, b], sel, "#3B82F6").map((s) => s.color)).toEqual(["#3B82F6", "ink"]);
    expect(deleteStrokes([a, b], sel)).toEqual([b]);
    const copies = cloneStrokes([a, b], sel, 28, 28, ids);
    expect(copies).toHaveLength(1);
    expect(copies[0].id).not.toBe("a");
    expect(copies[0].points[0]).toMatchObject({ x: 28, y: 28 });
    expect(a.points[0]).toMatchObject({ x: 0, y: 0 }); // the original is untouched
  });
  it("bounds a selection including the stroke width", () => {
    const b = selectionBounds([line("a", 10, 30, 5, 3, 4), line("b", 500, 600)], new Set(["a"]));
    expect(b).toEqual({ x: 8, y: 3, w: 24, h: 4 });
    expect(selectionBounds([], new Set(["x"]))).toBeNull();
  });
});
