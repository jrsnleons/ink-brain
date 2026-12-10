import { describe, expect, it } from "vitest";
import type { Stroke } from "@/lib/ink/types";
import { pageMatrix, viewCorners } from "@/lib/viewport/transform";
import {
  FREEFORM_LABEL_GAP,
  FREEFORM_LABEL_WIDTH,
  PAGE_LABEL_WIDTH,
  freeformLabelBoxes,
  labelOnScreen,
  labelsInView,
  pageLabelBoxes,
  pageViewRect,
} from "./labelLayout";
import { groupTimedLines } from "./timeLines";

function stroke(x0: number, y: number, time: number): Stroke {
  return {
    id: `${x0}-${y}`,
    tool: "pen",
    color: "ink",
    size: 4,
    video_time_s: time,
    points: [
      { x: x0, y, pressure: 0.5, t: 0 },
      { x: x0 + 300, y: y + 10, pressure: 0.5, t: 10 },
    ],
  };
}

const SIZE = { w: 800, h: 1200 };

describe("label boxes", () => {
  const lines = groupTimedLines([stroke(300, 200, 12), stroke(900, 1200, 70)]);

  it("keeps the line's left edge in the time line", () => {
    expect(lines.map((l) => l.x)).toEqual([300, 900]);
  });

  it("page mode puts labels in the left margin at the line height", () => {
    const boxes = pageLabelBoxes(lines);
    expect(boxes.map((b) => [b.x, b.width])).toEqual([
      [0, PAGE_LABEL_WIDTH],
      [0, PAGE_LABEL_WIDTH],
    ]);
    expect(boxes[0].y).toBeCloseTo(205);
  });

  it("freeform puts each label just left of its line's start", () => {
    const [a, b] = freeformLabelBoxes(lines);
    expect(a.x + a.width + FREEFORM_LABEL_GAP).toBe(300);
    expect(b.x + b.width + FREEFORM_LABEL_GAP).toBe(900);
    expect(a.width).toBe(FREEFORM_LABEL_WIDTH);
  });
});

describe("label on screen", () => {
  const [box] = pageLabelBoxes(groupTimedLines([stroke(100, 400, 5)]));

  it("scales and moves with the view, like the ink", () => {
    const v = { x: 500, y: 700, scale: 0.8, rotation: 0 };
    const p = labelOnScreen(box, v, SIZE);
    expect(p.fontPx).toBeCloseTo(box.fontSize * 0.8);
    // Same point as the CSS matrix the engine puts on the world layer.
    const [a, , , d, e, f] = pageMatrix(v, SIZE);
    expect(p.right).toBeCloseTo(a * (box.x + box.width) + e);
    expect(p.y).toBeCloseTo(d * box.y + f);
  });

  it("a pan by (dx, dy) on screen moves the label by exactly that", () => {
    const v0 = { x: 500, y: 700, scale: 0.6, rotation: 0 };
    const v1 = { ...v0, x: v0.x - 40 / 0.6, y: v0.y + 90 / 0.6 };
    const a = labelOnScreen(box, v0, SIZE);
    const b = labelOnScreen(box, v1, SIZE);
    expect(b.right - a.right).toBeCloseTo(40);
    expect(b.y - a.y).toBeCloseTo(-90);
  });

  it("adds the page's top for stacked pages", () => {
    const v = { x: 500, y: 700, scale: 1, rotation: 0 };
    expect(labelOnScreen(box, v, SIZE, 1462).y - labelOnScreen(box, v, SIZE, 0).y).toBeCloseTo(1462);
  });
});

describe("labels in view", () => {
  const boxes = pageLabelBoxes(groupTimedLines([stroke(100, 200, 1), stroke(100, 900, 2), stroke(100, 3000, 3)]));

  it("hides labels that are off screen", () => {
    // Zoomed out to 50%: the screen shows 1600 x 2400 page units around (500, 700).
    const v = { x: 500, y: 700, scale: 0.5, rotation: 0 };
    const rect = pageViewRect(viewCorners(v, SIZE), 0);
    expect(rect.w).toBeCloseTo(1600);
    expect(labelsInView(boxes, rect).map((b) => b.time)).toEqual([1, 2]);
  });

  it("hides labels that are panned past the left edge", () => {
    // View centred far right: the 0..104 margin is out of sight.
    const v = { x: 2000, y: 700, scale: 1, rotation: 0 };
    const rect = pageViewRect(viewCorners(v, SIZE), 0);
    expect(labelsInView(boxes, rect)).toEqual([]);
  });

  it("uses the page's own units on lower pages", () => {
    const v = { x: 500, y: 1462 + 900, scale: 1, rotation: 0 };
    const rect = pageViewRect(viewCorners(v, SIZE), 1462);
    expect(labelsInView(boxes, rect).map((b) => b.time)).toEqual([2]);
  });

  it("padding keeps labels just outside the edge so they do not pop in", () => {
    const rect = { x: 0, y: 0, w: 800, h: 100 };
    expect(labelsInView(boxes, rect).map((b) => b.time)).toEqual([]);
    expect(labelsInView(boxes, rect, 150).map((b) => b.time)).toEqual([1]);
  });

  it("no view means everything", () => {
    expect(labelsInView(boxes, null)).toHaveLength(3);
  });
});
