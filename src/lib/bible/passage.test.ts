import { describe, expect, it } from "vitest";
import { chapterUrl, fetchPassage, Lru, normalizeRows, parsePassageParams, PassageError, sliceVerses, type FetchLike } from "./passage";
import { verseOfTheDay, votdList, dayOfYear } from "./votd";
import { getBook } from "./books";

const chapter = Array.from({ length: 5 }, (_, i) => ({ pk: i, verse: i + 1, text: `Verse<S>1</S> ${i + 1} &amp; text` }));
const okFetch = (data: unknown): FetchLike => async () => ({ ok: true, status: 200, json: async () => data });

describe("sliceVerses / normalizeRows", () => {
  const rows = normalizeRows([...chapter].reverse());
  it("sorts and cleans", () => {
    expect(rows.map((r) => r.verse)).toEqual([1, 2, 3, 4, 5]);
    expect(rows[0].text).toBe("Verse 1 & text");
  });
  it("slices ranges", () => expect(sliceVerses(rows, 2, 3).map((r) => r.verse)).toEqual([2, 3]));
  it("999 means to end", () => expect(sliceVerses(rows, 4, 999).map((r) => r.verse)).toEqual([4, 5]));
  it("ignores junk rows", () => expect(normalizeRows([null, { verse: "x" }, { verse: 1, text: "ok" }, 5])).toEqual([{ verse: 1, text: "ok" }]));
  it("non-array gives nothing", () => expect(normalizeRows({ error: 1 })).toEqual([]));
});

describe("parsePassageParams", () => {
  const q = (s: string) => parsePassageParams(new URLSearchParams(s));
  it("accepts a valid request", () =>
    expect(q("t=NKJV&b=43&c=3&v1=16&v2=17")).toEqual({ t: "NKJV", ref: { book: 43, chapter: 3, verse_from: 16, verse_to: 17 } }));
  it("v2 optional", () => expect(q("t=KJV&b=43&c=3&v1=16")).toMatchObject({ ref: { verse_to: 16 } }));
  it("rejects unknown translation", () => expect(q("t=XYZ&b=43&c=3&v1=1")).toHaveProperty("error"));
  it("rejects bad book, chapter, range", () => {
    expect(q("t=KJV&b=67&c=1&v1=1")).toHaveProperty("error");
    expect(q("t=KJV&b=43&c=22&v1=1")).toHaveProperty("error");
    expect(q("t=KJV&b=43&c=3&v1=5&v2=2")).toHaveProperty("error");
    expect(q("t=KJV&b=abc&c=3&v1=5")).toHaveProperty("error");
  });
});

describe("fetchPassage", () => {
  const ref = { book: 43, chapter: 3, verse_from: 2, verse_to: 3 };
  it("returns a labelled passage", async () => {
    const p = await fetchPassage(ref, "KJV", okFetch(chapter));
    expect(p.label).toBe("John 3:2–3");
    expect(p.verses).toHaveLength(2);
    expect(p.translation).toBe("KJV");
  });
  it("calls the bolls.life chapter URL", async () => {
    let seen = "";
    await fetchPassage(ref, "NKJV", async (u) => {
      seen = u;
      return { ok: true, status: 200, json: async () => chapter };
    });
    expect(seen).toBe("https://bolls.life/get-text/NKJV/43/3/");
    expect(chapterUrl("ESV", 1, 1)).toBe("https://bolls.life/get-text/ESV/1/1/");
  });
  it("maps upstream errors to 502", async () => {
    await expect(fetchPassage(ref, "KJV", async () => ({ ok: false, status: 500, json: async () => ({}) }))).rejects.toMatchObject({ status: 502 });
    await expect(fetchPassage(ref, "KJV", async () => { throw new Error("dns"); })).rejects.toBeInstanceOf(PassageError);
  });
  it("404 when no verses match", async () => {
    await expect(fetchPassage({ ...ref, verse_from: 40, verse_to: 41 }, "KJV", okFetch(chapter))).rejects.toMatchObject({ status: 404 });
  });
  it("times out", async () => {
    const hang: FetchLike = (_u, init) =>
      new Promise((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("aborted"))));
    await expect(fetchPassage(ref, "KJV", hang, 10)).rejects.toMatchObject({ status: 502, message: "Upstream timed out" });
  });
});

describe("Lru", () => {
  it("evicts the least recently used", () => {
    const l = new Lru<number>(2);
    l.set("a", 1);
    l.set("b", 2);
    l.get("a");
    l.set("c", 3);
    expect(l.get("b")).toBeUndefined();
    expect(l.get("a")).toBe(1);
    expect(l.size).toBe(2);
  });
});

describe("verse of the day", () => {
  it("has about 120 valid refs", () => {
    const list = votdList();
    expect(list.length).toBeGreaterThanOrEqual(115);
    for (const r of list) {
      const b = getBook(r.book);
      expect(b).toBeTruthy();
      expect(r.chapter).toBeLessThanOrEqual(b!.chapters);
      expect(r.verse_from).toBeGreaterThanOrEqual(1);
    }
  });
  it("is deterministic and changes daily", () => {
    const a = verseOfTheDay(new Date(2026, 5, 1, 8));
    const b = verseOfTheDay(new Date(2026, 5, 1, 22));
    const c = verseOfTheDay(new Date(2026, 5, 2, 8));
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });
  it("day of year", () => {
    expect(dayOfYear(new Date(2026, 0, 1))).toBe(1);
    expect(dayOfYear(new Date(2026, 11, 31))).toBe(365);
  });
  it("consecutive days within a year never repeat", () => {
    const seen = new Set<string>();
    for (let d = 0; d < 100; d++) seen.add(JSON.stringify(verseOfTheDay(new Date(2026, 0, 1 + d))));
    expect(seen.size).toBe(100);
  });
});

import { looksLikeUnavailableNotice } from "./passage";
import { TRANSLATIONS } from "./types";
import { describe as d2, it as i2, expect as e2 } from "vitest";

d2("unavailable translations", () => {
  i2("detects the bolls.life notice instead of verses", () => {
    const notice = "Biblica, Inc. has prohibited me from using the NIV translation; ".repeat(8);
    e2(looksLikeUnavailableNotice([{ text: notice }, { text: notice }])).toBe(true);
    e2(looksLikeUnavailableNotice([{ text: "The LORD is my shepherd; I shall not want." }])).toBe(false);
  });
  i2("does not offer NIV", () => {
    e2(TRANSLATIONS.map((t) => t.id)).not.toContain("NIV");
  });
});
