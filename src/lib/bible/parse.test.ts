import { describe, expect, it } from "vitest";
import { BOOKS, findBookId } from "./books";
import { END_OF_CHAPTER, findVerseRefs, formatRef } from "./parse";

const one = (s: string) => {
  const r = findVerseRefs(s);
  expect(r).toHaveLength(1);
  return r[0];
};
const tup = (s: string) => {
  const r = one(s);
  return [r.book, r.chapter, r.verse_from, r.verse_to];
};

describe("books", () => {
  it("has 66 books numbered in order", () => {
    expect(BOOKS).toHaveLength(66);
    BOOKS.forEach((b, i) => expect(b.id).toBe(i + 1));
    expect(BOOKS[0].name).toBe("Genesis");
    expect(BOOKS[65].name).toBe("Revelation");
  });
  it("resolves aliases", () => {
    expect(findBookId("Jn")).toBe(43);
    expect(findBookId("Jhn")).toBe(43);
    expect(findBookId("1 Cor.")).toBe(46);
    expect(findBookId("I Corinthians")).toBe(46);
    expect(findBookId("First Corinthians")).toBe(46);
    expect(findBookId("Song of Songs")).toBe(22);
    expect(findBookId("SoS")).toBe(22);
    expect(findBookId("Psalm")).toBe(19);
    expect(findBookId("3 Jn")).toBe(64);
  });
});

describe("findVerseRefs", () => {
  it("John 3:16", () => expect(tup("Read John 3:16 today")).toEqual([43, 3, 16, 16]));
  it("abbreviation and hyphen range", () => expect(tup("Jn 3:16-18")).toEqual([43, 3, 16, 18]));
  it("en dash range with numbered book", () => expect(tup("1 Cor 13:4–7")).toEqual([46, 13, 4, 7]));
  it("em dash range", () => expect(tup("Romans 8:28—30")).toEqual([45, 8, 28, 30]));
  it("comma list gives two refs", () => {
    const r = findVerseRefs("Romans 8:28,31");
    expect(r.map((x) => [x.chapter, x.verse_from, x.verse_to])).toEqual([[8, 28, 28], [8, 31, 31]]);
  });
  it("comma list with a range", () => {
    const r = findVerseRefs("Rom 8:28, 31-33");
    expect(r.map((x) => [x.verse_from, x.verse_to])).toEqual([[28, 28], [31, 33]]);
  });
  it("whole chapter uses the sentinel", () => expect(tup("Ps 23")).toEqual([19, 23, 1, END_OF_CHAPTER]));
  it("Psalm spelled out", () => expect(tup("Psalms 91")).toEqual([19, 91, 1, 999]));
  it("period after abbreviation", () => expect(tup("Gen. 1:1")).toEqual([1, 1, 1, 1]));
  it("OCR spaces around colon", () => expect(tup("John 3 : 16")).toEqual([43, 3, 16, 16]));
  it("spaces around dash", () => expect(tup("John 3:16 - 18")).toEqual([43, 3, 16, 18]));
  it("Roman numeral prefix", () => expect(tup("II Timothy 3:16")).toEqual([55, 3, 16, 16]));
  it("First/Second prefix", () => expect(tup("First Corinthians 13:4")).toEqual([46, 13, 4, 4]));
  it("Song of Songs", () => expect(tup("Song of Songs 2:4")).toEqual([22, 2, 4, 4]));
  it("1 John distinct from John", () => expect(tup("1 John 4:8")).toEqual([62, 4, 8, 8]));
  it("lowercase with colon is accepted", () => expect(tup("see john 3:16")).toEqual([43, 3, 16, 16]));
  it("single-chapter book bare number is a verse", () => expect(tup("Jude 5")).toEqual([65, 1, 5, 5]));
  it("reports index, length and raw", () => {
    const r = one("Pray, see Psalm 46:1 now");
    expect(r.index).toBe(10);
    expect(r.raw).toBe("Psalm 46:1");
    expect(r.length).toBe(10);
  });
  it("finds several refs in a sentence", () => {
    const r = findVerseRefs("Compare Matt 5:3 with Luke 6:20 and Ps 1.");
    expect(r.map((x) => x.book)).toEqual([40, 42, 19]);
  });
  it("ref at end of text with trailing period", () => expect(tup("Trust God. Prov 3:5.")).toEqual([20, 3, 5, 5]));

  // negatives
  it("ignores the word Job alone", () => expect(findVerseRefs("He lost his Job last week")).toEqual([]));
  it("ignores 'Mark my words'", () => expect(findVerseRefs("Mark my words, it works")).toEqual([]));
  it("ignores lowercase chapter-only 'job 3'", () => expect(findVerseRefs("my job 3 times a week")).toEqual([]));
  it("ignores times without a book", () => expect(findVerseRefs("Meet at 3:16pm")).toEqual([]));
  it("ignores chapter beyond the book", () => expect(findVerseRefs("John 99:1")).toEqual([]));
  it("ignores Psalm 151", () => expect(findVerseRefs("Psalm 151")).toEqual([]));
  it("ignores verse 0", () => expect(findVerseRefs("John 3:0")).toEqual([]));
  it("ignores names embedded in other words", () => expect(findVerseRefs("Johnson 3:16 and Marking 4:2")).toEqual([]));
  it("ignores plain text", () => expect(findVerseRefs("Dear God, thank you for today.")).toEqual([]));
});

describe("formatRef", () => {
  const base = { book: 43, chapter: 3 };
  it("single verse", () => expect(formatRef({ ...base, verse_from: 16, verse_to: 16 })).toBe("John 3:16"));
  it("range with en dash", () => expect(formatRef({ ...base, verse_from: 16, verse_to: 17 })).toBe("John 3:16–17"));
  it("whole chapter", () => expect(formatRef({ book: 19, chapter: 23, verse_from: 1, verse_to: 999 })).toBe("Psalm 23"));
  it("to end of chapter", () => expect(formatRef({ book: 19, chapter: 23, verse_from: 4, verse_to: 999 })).toBe("Psalm 23:4–end"));
  it("numbered book", () => expect(formatRef({ book: 46, chapter: 13, verse_from: 4, verse_to: 7 })).toBe("1 Corinthians 13:4–7"));
  it("round trips through the parser", () => {
    const r = one("1 Cor 13:4–7");
    expect(formatRef(r)).toBe("1 Corinthians 13:4–7");
  });
});
