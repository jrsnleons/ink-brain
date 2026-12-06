import { describe, expect, it } from "vitest";
import { END_OF_CHAPTER } from "@/lib/bible/parse";
import { splitPassageRef } from "./ref";

const r = (book: number, chapter: number, verse_from: number, verse_to: number) => ({ book, chapter, verse_from, verse_to });

describe("splitPassageRef", () => {
  it("handles a plain range with the plural book name", () => {
    expect(splitPassageRef("Psalms 119:41-48")).toEqual([r(19, 119, 41, 48)]);
    expect(splitPassageRef("Philippians 3:4-11")).toEqual([r(50, 3, 4, 11)]);
  });
  it("handles a single verse and a whole chapter", () => {
    expect(splitPassageRef("John 3:16")).toEqual([r(43, 3, 16, 16)]);
    expect(splitPassageRef("Psalm 23")).toEqual([r(19, 23, 1, END_OF_CHAPTER)]);
  });
  it("splits a range across chapters", () => {
    expect(splitPassageRef("John 3:16-4:2")).toEqual([r(43, 3, 16, END_OF_CHAPTER), r(43, 4, 1, 2)]);
    expect(splitPassageRef("Genesis 1:30–3:2")).toEqual([r(1, 1, 30, END_OF_CHAPTER), r(1, 2, 1, END_OF_CHAPTER), r(1, 3, 1, 2)]);
  });
  it("splits chapter ranges", () => {
    expect(splitPassageRef("Genesis 1-2")).toEqual([r(1, 1, 1, END_OF_CHAPTER), r(1, 2, 1, END_OF_CHAPTER)]);
  });
  it("handles comma lists and numbered books", () => {
    expect(splitPassageRef("Romans 8:28, 31-32")).toEqual([r(45, 8, 28, 28), r(45, 8, 31, 32)]);
    expect(splitPassageRef("1 Corinthians 13:4-7")).toEqual([r(46, 13, 4, 7)]);
  });
  it("handles semicolon lists, inheriting the book", () => {
    expect(splitPassageRef("Psalm 1; 3:2")).toEqual([r(19, 1, 1, END_OF_CHAPTER), r(19, 3, 2, 2)]);
    expect(splitPassageRef("Psalm 23:1; John 3:16")).toEqual([r(19, 23, 1, 1), r(43, 3, 16, 16)]);
  });
  it("returns [] for nonsense or out-of-range chapters", () => {
    expect(splitPassageRef("")).toEqual([]);
    expect(splitPassageRef("Hezekiah 3:4")).toEqual([]);
    expect(splitPassageRef("John 99:1")).toEqual([]);
  });
});
