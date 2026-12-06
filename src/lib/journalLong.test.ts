import { describe, expect, it } from "vitest";
import {
  GROW_MARGIN,
  SLICE_HEIGHT,
  SLICE_OVERLAP,
  grownHeight,
  isLongJournal,
  mergeSliceBlocks,
  planSlices,
  sliceStrokes,
  strokeSpan,
} from "./journalLong";
import type { Stroke } from "./ink/types";

const stroke = (ys: number[]): Stroke => ({
  id: "s" + ys.join("-"),
  tool: "pen",
  color: "ink",
  size: 5,
  points: ys.map((y, i) => ({ x: 10 + i, y, pressure: 0.5, t: i })),
});
const box = (y: number, h = 40) => ({ x: 50, y, w: 400, h });

describe("long journal growth", () => {
  it("grows by one page when a stroke ends within 600 of the bottom", () => {
    expect(grownHeight(1414, 100)).toBe(1414);
    expect(grownHeight(1414, 1414 - GROW_MARGIN)).toBe(1414); // exactly 600 away: still fine
    expect(grownHeight(1414, 1414 - GROW_MARGIN + 1)).toBe(2828);
    expect(grownHeight(1414, 1400)).toBe(2828);
  });
  it("keeps growing until the stroke is clear of the margin, and never shrinks", () => {
    expect(grownHeight(1414, 5000)).toBe(1414 * 4);
    expect(grownHeight(2828, 50)).toBe(2828);
    expect(grownHeight(10, 0)).toBe(1414);
  });
  it("only a journal with a single page is a long entry", () => {
    expect(isLongJournal("journal", 1)).toBe(true);
    expect(isLongJournal("journal", 0)).toBe(true);
    expect(isLongJournal("journal", 3)).toBe(false);
    expect(isLongJournal("quick", 1)).toBe(false);
  });
});

describe("slicing a tall page", () => {
  const step = SLICE_HEIGHT - SLICE_OVERLAP;

  it("is one window for a normal page and none when empty", () => {
    expect(planSlices([])).toEqual([]);
    expect(planSlices([{ minY: 10, maxY: 1300 }])).toEqual([{ y0: 0, y1: SLICE_HEIGHT }]);
  });
  it("a page about three windows tall gives three overlapping windows", () => {
    const slices = planSlices([
      { minY: 50, maxY: 80 },
      { minY: step + 200, maxY: step + 260 },
      { minY: 2 * step + 300, maxY: 2 * step + 360 },
    ]);
    expect(slices).toEqual([
      { y0: 0, y1: SLICE_HEIGHT },
      { y0: step, y1: step + SLICE_HEIGHT },
      { y0: 2 * step, y1: 2 * step + SLICE_HEIGHT },
    ]);
    expect(slices[1].y0).toBeLessThan(slices[0].y1);
  });
  it("skips empty windows in the middle", () => {
    const slices = planSlices([
      { minY: 50, maxY: 80 },
      { minY: 3 * step + 100, maxY: 3 * step + 140 },
    ]);
    expect(slices.map((s) => s.y0)).toEqual([0, 3 * step]);
  });
  it("skips a window whose only ink already sat in the overlap above it", () => {
    expect(planSlices([{ minY: step + 10, maxY: step + 60 }]).map((s) => s.y0)).toEqual([0]);
  });
  it("moves strokes into the window and drops the ones outside", () => {
    const out = sliceStrokes([stroke([100, 200]), stroke([2000, 2100]), stroke([1300, 1500])], { y0: 1294, y1: 2708 });
    expect(out).toHaveLength(2);
    expect(out[0].points.map((p) => p.y)).toEqual([706, 806]);
    expect(out[1].points.map((p) => p.y)).toEqual([6, 206]);
    expect(strokeSpan(stroke([5, 9, 7]))).toEqual({ minY: 5, maxY: 9 });
  });
});

describe("merging window results", () => {
  const step = SLICE_HEIGHT - SLICE_OVERLAP;
  const s0 = { y0: 0, y1: SLICE_HEIGHT };
  const s1 = { y0: step, y1: step + SLICE_HEIGHT };
  const s2 = { y0: 2 * step, y1: 2 * step + SLICE_HEIGHT };

  it("offsets boxes back into page units and keeps reading order", () => {
    const out = mergeSliceBlocks([
      { slice: s2, blocks: [{ bbox: box(300), text: "c" }] },
      { slice: s0, blocks: [{ bbox: box(100), text: "a" }] },
      { slice: s1, blocks: [{ bbox: box(400), text: "b" }] },
    ]);
    expect(out.map((b) => b.text)).toEqual(["a", "b", "c"]);
    expect(out.map((b) => b.bbox.y)).toEqual([100, step + 400, 2 * step + 300]);
  });
  it("keeps a line in the overlap exactly once", () => {
    // A line at page y 1310..1350 is seen by window 0 (at y 1310) and window 1 (at y 16).
    const out = mergeSliceBlocks([
      { slice: s0, blocks: [{ bbox: box(100), text: "top" }, { bbox: box(1310), text: "shared" }] },
      { slice: s1, blocks: [{ bbox: box(1310 - step), text: "shared" }, { bbox: box(300), text: "next" }] },
    ]);
    expect(out.map((b) => b.text)).toEqual(["top", "shared", "next"]);
    expect(out[1].bbox.y).toBe(1310);
  });
  it("a block cut by the upper window's bottom edge comes whole from the lower window", () => {
    // Block at page 1380..1480: window 0 sees only its top part (centre 1397); window 1 sees all (centre 1430).
    const out = mergeSliceBlocks([
      { slice: s0, blocks: [{ bbox: box(1380, 34), text: "cut" }] },
      { slice: s1, blocks: [{ bbox: box(1380 - step, 100), text: "whole" }] },
    ]);
    expect(out.map((b) => b.text)).toEqual(["whole"]);
    expect(out[0].bbox).toEqual({ x: 50, y: 1380, w: 400, h: 100 });
  });
  it("does not drop anything when windows do not overlap", () => {
    const far = { y0: 5000, y1: 5000 + SLICE_HEIGHT };
    const out = mergeSliceBlocks([
      { slice: s0, blocks: [{ bbox: box(1390), text: "a" }] },
      { slice: far, blocks: [{ bbox: box(0), text: "b" }] },
    ]);
    expect(out.map((b) => b.text)).toEqual(["a", "b"]);
  });
});
