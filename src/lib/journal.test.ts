import { describe, expect, it } from "vitest";
import { journalTitle, sameRefs, touchesPageBottom, uniqueRefs } from "./journal";

describe("journal helpers", () => {
  it("titles an entry with the weekday, day and month", () => {
    expect(journalTitle(new Date(2026, 11, 6))).toBe("Sunday, 6 December");
  });
  it("dedupes references and compares them without order", () => {
    const a = { book: 45, chapter: 8, verse_from: 28, verse_to: 28 };
    const b = { book: 19, chapter: 46, verse_from: 10, verse_to: 10 };
    expect(uniqueRefs([a, a, b])).toEqual([a, b]);
    expect(sameRefs([a, b], [b, a])).toBe(true);
    expect(sameRefs([a], [a, b])).toBe(false);
  });
  it("detects ink in the bottom 15% of a page", () => {
    expect(touchesPageBottom([{ y: 100 }, { y: 1300 }], 1414)).toBe(true);
    expect(touchesPageBottom([{ y: 100 }, { y: 1200 }], 1414)).toBe(false);
  });
});
