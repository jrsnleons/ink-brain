import { describe, expect, it } from "vitest";
import type { DevoSection } from "@/lib/data/types";
import type { Stroke } from "@/lib/ink/types";
import { buildSections } from "./sections";
import {
  LONG_GROWTH,
  QUESTION_GROWTH,
  actionProgress,
  addAction,
  dropBlankActions,
  editAction,
  grownBy,
  longDate,
  monthKey,
  pageHeightFor,
  progressLabel,
  questionProgress,
  readWindows,
  removeAction,
  toggleAction,
} from "./writing";

const stroke = (ys: number[], tool: Stroke["tool"] = "pen"): Stroke => ({
  id: String(Math.random()),
  tool,
  color: "ink",
  size: 3,
  points: ys.map((y, i) => ({ x: 10 + i, y, pressure: 0.5, t: i })),
});

describe("grownBy", () => {
  it("leaves a page alone while the stroke is well above the bottom", () => {
    expect(grownBy(700, 399, QUESTION_GROWTH)).toBe(700);
    expect(grownBy(700, 400, QUESTION_GROWTH)).toBe(700);
  });
  it("question pages grow by 700 when a stroke ends within 300 of the bottom", () => {
    expect(grownBy(700, 401, QUESTION_GROWTH)).toBe(1400);
    expect(grownBy(700, 650, QUESTION_GROWTH)).toBe(1400);
    expect(grownBy(1400, 1101, QUESTION_GROWTH)).toBe(2100);
  });
  it("grows more than once for a stroke far below", () => {
    expect(grownBy(700, 2000, QUESTION_GROWTH)).toBe(2800);
  });
  it("reflect and prayer grow by 1414 within 600 of the bottom", () => {
    expect(grownBy(1414, 814, LONG_GROWTH)).toBe(1414);
    expect(grownBy(1414, 815, LONG_GROWTH)).toBe(2828);
  });
  it("never shrinks and never goes under the start height", () => {
    expect(grownBy(3000, 10, LONG_GROWTH)).toBe(3000);
    expect(grownBy(100, 10, QUESTION_GROWTH)).toBe(700);
  });
});

describe("pageHeightFor", () => {
  it("uses the stored height when it is larger than the start", () => {
    expect(pageHeightFor("question", 1400)).toBe(1400);
    expect(pageHeightFor("question", 0)).toBe(700);
    expect(pageHeightFor("reflect", 1000)).toBe(1414);
    expect(pageHeightFor("prayer", undefined)).toBe(1414);
  });
});

describe("progress", () => {
  const sections: DevoSection[] = buildSections(["a", "b", "c", "d"]);
  it("counts questions with ink only", () => {
    const strokes: Stroke[][] = [[stroke([5])], [], [stroke([5])], [], [stroke([5])], []];
    expect(questionProgress(sections, strokes)).toEqual({ answered: 2, total: 4 });
  });
  it("counts finished actions and ignores blank rows", () => {
    expect(
      actionProgress([
        { id: "1", text: "Pray", done: true },
        { id: "2", text: "Call", done: false },
        { id: "3", text: "  ", done: true },
      ]),
    ).toEqual({ done: 1, total: 2 });
  });
  it("makes the label", () => {
    expect(progressLabel({ answered: 3, total: 4 }, { done: 2, total: 3 })).toBe("3 of 4 questions answered · 2/3 actions done");
    expect(progressLabel({ answered: 1, total: 1 }, { done: 0, total: 0 })).toBe("1 of 1 question answered");
    expect(progressLabel({ answered: 0, total: 0 }, { done: 0, total: 0 })).toBe("Not started");
  });
});

describe("readWindows", () => {
  it("is empty without pen ink", () => {
    expect(readWindows([])).toEqual([]);
    expect(readWindows([stroke([10, 20], "highlighter")])).toEqual([]);
  });
  it("is one standard page when the ink fits one", () => {
    expect(readWindows([stroke([10, 600])])).toEqual([{ y0: 0, y1: 1414 }]);
  });
  it("slices a tall page like the long journal", () => {
    const w = readWindows([stroke([10, 100]), stroke([2000, 2100])]);
    expect(w.length).toBeGreaterThanOrEqual(2);
    expect(w[0].y0).toBe(0);
    expect(w[0].y1).toBe(1414);
  });
});

describe("application list", () => {
  it("adds trimmed text and skips blanks", () => {
    expect(addAction([], "  Call Sam ", "x")).toEqual([{ id: "x", text: "Call Sam", done: false }]);
    expect(addAction([], "   ", "x")).toEqual([]);
  });
  it("toggles, edits, removes and drops blanks", () => {
    let items = addAction(addAction([], "One", "1"), "Two", "2");
    items = toggleAction(items, "2");
    expect(items[1].done).toBe(true);
    items = editAction(items, "1", "");
    expect(dropBlankActions(items).map((i) => i.id)).toEqual(["2"]);
    expect(removeAction(items, "2").map((i) => i.id)).toEqual(["1"]);
  });
});

describe("dates", () => {
  it("formats a calendar day without a time zone shift", () => {
    expect(longDate("2026-12-06")).toBe("Sunday, December 6, 2026");
    expect(longDate(null)).toBe("");
  });
  it("steps months back across a year", () => {
    expect(monthKey(new Date(2026, 0, 15), 1)).toBe("2025-12");
    expect(monthKey(new Date(2026, 11, 5))).toBe("2026-12");
  });
});
