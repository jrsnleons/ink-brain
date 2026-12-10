import { describe, expect, it } from "vitest";
import type { Block } from "@/lib/data/types";
import { iou, matchBlocks, normalizeTagName, tagColor, tagKey, visibleSuggestions } from "./blocks";

const block = (id: string, bbox: Block["bbox"]): Block => ({
  id,
  note_id: "n",
  page_id: "p",
  bbox,
  text: id,
  ink_ref: null,
  video_time_s: null,
  is_prayer: false,
  order: 0,
  suggested_tags: [],
  suggested_prayer: false,
  suggested_links: [],
  created_at: "",
  updated_at: "",
});

describe("iou", () => {
  it("is 1 for identical boxes and 0 for disjoint ones", () => {
    const a = { x: 0, y: 0, w: 100, h: 50 };
    expect(iou(a, a)).toBe(1);
    expect(iou(a, { x: 200, y: 200, w: 10, h: 10 })).toBe(0);
  });
  it("computes partial overlap", () => {
    expect(iou({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 0, w: 10, h: 10 })).toBeCloseTo(50 / 150);
  });
});

describe("matchBlocks", () => {
  const old = [block("a", { x: 0, y: 0, w: 100, h: 40 }), block("b", { x: 0, y: 100, w: 100, h: 40 })];
  it("keeps ids of overlapping blocks and gives new ones none", () => {
    const out = matchBlocks(old, [
      { bbox: { x: 2, y: 102, w: 100, h: 40 }, text: "second", suggested_tags: ["x"] },
      { bbox: { x: 0, y: 300, w: 100, h: 40 }, text: "new", suggested_tags: [] },
    ]);
    expect(out[0].id).toBe("b");
    expect(out[1].id).toBeUndefined();
    expect(out.map((o) => o.order)).toEqual([0, 1]);
  });
  it("uses each old block once, best overlap first", () => {
    const out = matchBlocks(old, [
      { bbox: { x: 0, y: 10, w: 100, h: 40 }, text: "weaker", suggested_tags: [] },
      { bbox: { x: 0, y: 0, w: 100, h: 40 }, text: "better", suggested_tags: [] },
    ]);
    expect(out[1].id).toBe("a");
    expect(out[0].id).toBeUndefined();
  });
  it("ignores overlaps at or below the threshold", () => {
    const out = matchBlocks(old, [{ bbox: { x: 80, y: 0, w: 100, h: 40 }, text: "edge", suggested_tags: [] }]);
    expect(out[0].id).toBeUndefined();
  });
});

describe("tags", () => {
  it("normalizes names", () => {
    expect(normalizeTagName("  #Be Still ")).toBe("be-still");
    expect(normalizeTagName("###")).toBe("");
  });
  it("gives a stable colour", () => {
    expect(tagColor({ name: "prayer", color: null })).toBe(tagColor({ name: "Prayer", color: null }));
    expect(tagColor({ name: "x", color: "#112233" })).toBe("#112233");
  });
});

describe("matchBlocks prayer hint", () => {
  const old = [{ ...block("a", { x: 0, y: 0, w: 100, h: 40 }), is_prayer: true }, block("b", { x: 0, y: 100, w: 100, h: 40 })];
  it("passes the prayer hint on, but not for a block that is already tracked", () => {
    const out = matchBlocks(old, [
      { bbox: { x: 0, y: 0, w: 100, h: 40 }, text: "tracked", suggested_tags: [], prayer_request: true },
      { bbox: { x: 0, y: 100, w: 100, h: 40 }, text: "maybe", suggested_tags: [], prayer_request: true },
      { bbox: { x: 0, y: 300, w: 100, h: 40 }, text: "plain", suggested_tags: [] },
    ]);
    expect(out.map((b) => b.suggested_prayer)).toEqual([false, true, false]);
  });
});

describe("visibleSuggestions (T-3)", () => {
  it("trims, de-duplicates and drops tags the block already has", () => {
    expect(visibleSuggestions(["Faith", "faith", " Hope ", "#Grace", ""], ["grace"])).toEqual(["Faith", "Hope"]);
  });
});

describe("tag names (T-1, T-2)", () => {
  it("NFC and NFD spellings are one tag key", () => {
    expect(tagKey("Caf\u00e9")).toBe(tagKey("Cafe\u0301"));
    expect(normalizeTagName("Cafe\u0301")).toBe("caf\u00e9");
    expect(normalizeTagName("Caf\u00e9")).toBe(normalizeTagName("Cafe\u0301"));
  });
  it("a dotted capital I folds to a plain i", () => {
    expect(normalizeTagName("\u0130stanbul")).toBe("istanbul");
    expect(tagKey("\u0130STANBUL")).toBe("istanbul");
  });
  it("different letters stay different (cafe is not caf\u00e9)", () => {
    expect(tagKey("cafe")).not.toBe(tagKey("caf\u00e9"));
  });
  it("caps the length at 40 characters, counting an emoji as one", () => {
    expect(Array.from(normalizeTagName("x".repeat(600))).length).toBe(40);
    expect(Array.from(normalizeTagName("\u{1F600}".repeat(60))).length).toBe(40);
  });
});
