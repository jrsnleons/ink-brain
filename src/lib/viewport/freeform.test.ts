import { describe, expect, it } from "vitest";
import { AI_MAX_EDGE, aiRegion, bboxToWorld, freeformPageSize } from "./freeform";
import { patternStep } from "./background";
import { strokesBounds } from "@/lib/ink/cache";
import { mapFit, mapWorld } from "@/components/freeform/Minimap";
import type { Stroke } from "@/lib/ink/types";

const line = (id: string, x0: number, y0: number, x1: number, y1: number, tool: Stroke["tool"] = "pen"): Stroke => ({
  id,
  tool,
  color: "ink",
  size: 4,
  points: [
    { x: x0, y: y0, pressure: 0.5, t: 0 },
    { x: x1, y: y1, pressure: 0.5, t: 10 },
  ],
});

describe("freeform page size", () => {
  it("is at least the default page", () => {
    expect(freeformPageSize([])).toEqual({ width: 1000, height: 1414 });
    expect(freeformPageSize([line("a", 0, 0, 100, 100)])).toEqual({ width: 1000, height: 1414 });
  });
  it("grows to the strokes' bounding box, negative coordinates included", () => {
    const s = [line("a", -3000, -200, -2900, 0), line("b", 4000, 5000, 4100, 5200)];
    const size = freeformPageSize(s);
    expect(size.width).toBeGreaterThanOrEqual(7100);
    expect(size.height).toBeGreaterThanOrEqual(5400);
  });
});

describe("AI region", () => {
  it("is null with nothing written and ignores highlighter", () => {
    expect(aiRegion([])).toBeNull();
    expect(aiRegion([line("h", 0, 0, 10, 10, "highlighter")])).toBeNull();
  });
  it("scales big canvases down to the limit and maps boxes back", () => {
    const s = [line("a", -4000, -1000, -3900, -900), line("b", 3900, 2900, 4000, 3000)];
    const r = aiRegion(s)!;
    expect(Math.max(r.width, r.height)).toBeLessThanOrEqual(AI_MAX_EDGE);
    expect(r.scale).toBeLessThan(1);
    // The image's top-left pixel is the region origin, the bottom-right is its far corner.
    const b = strokesBounds(s)!;
    const full = bboxToWorld({ x: 0, y: 0, w: r.width, h: r.height }, r);
    expect(full.x).toBeCloseTo(b.x - 24, 3);
    expect(full.y).toBeCloseTo(b.y - 24, 3);
    expect(full.w).toBeCloseTo((b.w + 48), -1);
  });
  it("keeps 1px = 1 unit for small drawings", () => {
    const r = aiRegion([line("a", 100, 100, 400, 300)])!;
    expect(r.scale).toBe(1);
    expect(bboxToWorld({ x: 24, y: 24, w: 50, h: 20 }, r).x).toBeCloseTo(r.x + 24);
  });
});

describe("pattern step", () => {
  it("doubles the spacing while the dots are too dense and fades them", () => {
    expect(patternStep(32, 1).step).toBe(32);
    expect(patternStep(32, 1).fade).toBe(1);
    expect(patternStep(32, 0.1).step).toBe(256);
    expect(patternStep(32, 0.1).fade).toBe(1);
    expect(patternStep(32, 0.45).step).toBe(32);
    expect(patternStep(32, 0.45).fade).toBeLessThan(1);
  });
});

describe("minimap geometry", () => {
  it("covers strokes and the view, and fits inside the map", () => {
    const world = mapWorld({ x: 0, y: 0, w: 2000, h: 500 }, [
      [-100, -50],
      [500, -50],
      [500, 400],
      [-100, 400],
    ]);
    expect(world.x).toBeLessThan(-100);
    expect(world.x + world.w).toBeGreaterThan(2000);
    const { k, ox, oy } = mapFit(world);
    expect(world.w * k + 2 * 6).toBeLessThanOrEqual(150 + 1e-6);
    expect(world.h * k).toBeLessThanOrEqual(120);
    // Mapping the world's origin corner stays inside the map.
    expect(world.x * k + ox).toBeGreaterThanOrEqual(0);
    expect(world.y * k + oy).toBeGreaterThanOrEqual(0);
  });
});
