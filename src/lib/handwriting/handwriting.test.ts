import { describe, expect, it } from "vitest";
import type { Stroke } from "@/lib/ink/types";
import { MAX_EDGE, inkBounds, planCrop, transformStrokes, withinLimits } from "./geometry";
import { deleteWordBefore, insertAt, insertAtLimited, setNativeValue } from "./insert";
import { joinBlocks } from "./recognize";

const stroke = (pts: Array<[number, number]>, size = 3): Stroke => ({
  id: "s",
  tool: "pen",
  color: "#000",
  size,
  points: pts.map(([x, y]) => ({ x, y, pressure: 0.5, t: 0 })),
});

describe("planCrop", () => {
  it("returns null without ink", () => {
    expect(planCrop([])).toBeNull();
    expect(planCrop([stroke([])])).toBeNull();
  });

  it("crops to the bounds plus a 16px margin without scaling small ink", () => {
    const s = stroke([[100, 50], [200, 90]], 2);
    expect(inkBounds([s])).toEqual({ minX: 99, minY: 49, maxX: 201, maxY: 91 });
    const p = planCrop([s])!;
    expect(p.scale).toBe(1);
    expect(p.width).toBe(102 + 32);
    expect(p.height).toBe(42 + 32);
    expect(p.originX).toBe(83);
    expect(p.originY).toBe(33);
  });

  it("scales down so the height is at most 200", () => {
    const p = planCrop([stroke([[0, 0], [300, 468]], 0)])!; // 468 + 32 = 500 tall
    expect(p.height).toBe(200);
    expect(p.scale).toBeCloseTo(0.4);
    expect(p.width).toBe(Math.round(332 * 0.4));
  });

  it("keeps very wide ink within the edge and tile limits", () => {
    const p = planCrop([stroke([[0, 0], [9000, 100]], 0)])!;
    expect(p.width).toBeLessThanOrEqual(MAX_EDGE);
    expect(withinLimits(p.width, p.height)).toBe(true);
  });

  it("maps strokes into the output space and scales the pen", () => {
    const strokes = [stroke([[100, 100], [300, 468]], 4)];
    const plan = planCrop(strokes)!;
    const [t] = transformStrokes(strokes, plan);
    expect(t.points[0].x).toBeCloseTo((100 - plan.originX) * plan.scale);
    expect(t.size).toBeCloseTo(Math.max(1.5, 4 * plan.scale));
    for (const pt of t.points) {
      expect(pt.x).toBeGreaterThanOrEqual(0);
      expect(pt.y).toBeLessThanOrEqual(plan.height);
    }
  });
});

describe("insertAt", () => {
  it("appends with a space", () => {
    expect(insertAt("Hello", 5, 5, "world")).toEqual({ value: "Hello world", caret: 11 });
  });
  it("does not add a space into an empty field or after whitespace", () => {
    expect(insertAt("", 0, 0, " Sunday ")).toEqual({ value: "Sunday", caret: 6 });
    expect(insertAt("a ", 2, 2, "b").value).toBe("a b");
  });
  it("pads both sides when inserting mid-text and replaces a selection", () => {
    expect(insertAt("ab", 1, 1, "X")).toEqual({ value: "a X b", caret: 4 });
    expect(insertAt("one two three", 4, 7, "2")).toEqual({ value: "one 2 three", caret: 5 });
  });
  it("ignores empty text and clamps the range", () => {
    expect(insertAt("abc", 1, 1, "  ").value).toBe("abc");
    expect(insertAt("abc", 99, 99, "d").value).toBe("abc d");
  });
});

describe("deleteWordBefore", () => {
  it("removes the last word and the space before the caret", () => {
    expect(deleteWordBefore("one two three", 13)).toEqual({ value: "one two ", caret: 8 });
    expect(deleteWordBefore("one two ", 8)).toEqual({ value: "one ", caret: 4 });
  });
  it("works mid-text and on empty", () => {
    expect(deleteWordBefore("one two", 3)).toEqual({ value: " two", caret: 0 });
    expect(deleteWordBefore("", 0)).toEqual({ value: "", caret: 0 });
  });
});

describe("setNativeValue", () => {
  it("uses the prototype setter and dispatches a bubbling input event", () => {
    const events: Event[] = [];
    let stored = "";
    class FakeInput {
      get value() {
        return stored;
      }
      set value(v: string) {
        stored = v;
      }
      selection: [number, number] | null = null;
      setSelectionRange(a: number, b: number) {
        this.selection = [a, b];
      }
      dispatchEvent(e: Event) {
        events.push(e);
        return true;
      }
    }
    const el = new FakeInput();
    // Simulate React's value tracker: an own-property override that must be bypassed.
    let tracked = "";
    Object.defineProperty(el, "value", { get: () => tracked, set: (v: string) => (tracked = v), configurable: true });
    setNativeValue(el, "hi", 2);
    expect(stored).toBe("hi");
    expect(tracked).toBe("");
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe("input");
    expect(events[0].bubbles).toBe(true);
    expect(el.selection).toEqual([2, 2]);
  });
});

describe("joinBlocks", () => {
  const blocks = [{ text: " a  b " }, { text: "" }, { text: "c" }];
  it("joins with spaces or newlines", () => {
    expect(joinBlocks(blocks)).toBe("a b c");
    expect(joinBlocks(blocks, true)).toBe("a  b\nc");
  });
});

describe("insertAtLimited (H-1)", () => {
  it("behaves like insertAt when the text fits or there is no limit", () => {
    expect(insertAtLimited("abc", 3, 3, "def", 40)).toEqual({ ...insertAt("abc", 3, 3, "def"), trimmed: false });
    expect(insertAtLimited("abc", 3, 3, "def")).toEqual({ ...insertAt("abc", 3, 3, "def"), trimmed: false });
  });
  it("cuts pen text so a 40-character field never overflows", () => {
    const r = insertAtLimited("", 0, 0, "a".repeat(120), 40);
    expect(r.value.length).toBe(40);
    expect(r.trimmed).toBe(true);
    expect(r.caret).toBe(40);
  });
  it("cuts an 800-character insert into a 500-character box that already has text", () => {
    const r = insertAtLimited("What about", 10, 10, "word ".repeat(160), 500);
    expect(r.value.length).toBeLessThanOrEqual(500);
    expect(r.value.startsWith("What about word")).toBe(true);
    expect(r.trimmed).toBe(true);
  });
  it("inserts nothing when the field is already full", () => {
    const full = "x".repeat(40);
    const r = insertAtLimited(full, 40, 40, "more", 40);
    expect(r.value).toBe(full);
    expect(r.trimmed).toBe(true);
  });
  it("a selection being replaced frees room", () => {
    const r = insertAtLimited("1234567890", 0, 10, "abcdefghijklmnop", 10);
    expect(r.value).toBe("abcdefghij");
    expect(r.trimmed).toBe(true);
  });
});
