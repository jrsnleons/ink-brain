import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalStore } from "./local";

const base = { type: "journal", paper: "sepia", pattern: "lined" } as const;
const bbox = { x: 0, y: 0, w: 10, h: 10 };
const input = (text: string, order: number, extra: { id?: string; suggested_prayer?: boolean } = {}) => ({
  ...extra,
  bbox,
  text,
  order,
  suggested_tags: [] as string[],
});
let n = 0;
let store: LocalStore;

const at = (iso: string) => vi.setSystemTime(new Date(iso));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2026-12-06T10:00:00.000Z");
  store = new LocalStore(`prayers-${n++}`);
});
afterEach(() => vi.useRealTimers());

async function seed(suggested = true) {
  const note = await store.createNote({ ...base, title: "Alpha" });
  const page = await store.savePage({ note_id: note.id, index: 0, strokes: [], width: 1000, height: 1414 });
  const [b1, b2] = await store.replacePageBlocks(note.id, page.id, [
    input("Lord, heal Mum", 0, { suggested_prayer: suggested }),
    input("lunch", 1),
  ]);
  return { note, page, b1, b2 };
}

describe("LocalStore prayers", () => {
  it("persists suggested_prayer and defaults it to false", async () => {
    const { note, b1, b2 } = await seed();
    expect(b1.suggested_prayer).toBe(true);
    expect(b2.suggested_prayer).toBe(false);
    expect((await store.listBlocks(note.id)).map((b) => b.suggested_prayer)).toEqual([true, false]);
  });

  it("orders open by created desc, answered by answered_at desc, mixed open first", async () => {
    const a = await store.createPrayer({ text: "a" });
    at("2026-12-06T11:00:00.000Z");
    const b = await store.createPrayer({ text: "b" });
    at("2026-12-06T12:00:00.000Z");
    const c = await store.createPrayer({ text: "c" });
    at("2026-12-06T13:00:00.000Z");
    await store.markAnswered(b.id);
    at("2026-12-06T14:00:00.000Z");
    await store.markAnswered(a.id);

    expect((await store.listPrayers({ status: "open" })).map((p) => p.text)).toEqual(["c"]);
    expect((await store.listPrayers({ status: "answered" })).map((p) => p.text)).toEqual(["a", "b"]);
    expect((await store.listPrayers()).map((p) => p.text)).toEqual(["c", "a", "b"]);
    at("2026-12-06T15:00:00.000Z");
    const d = await store.createPrayer({ text: "d" });
    expect((await store.listPrayers({ status: "open" })).map((p) => p.id)).toEqual([d.id, c.id]);
  });

  it("filters by category case-insensitively", async () => {
    await store.createPrayer({ text: "a", category: "Family" });
    await store.createPrayer({ text: "b", category: "Work" });
    expect((await store.listPrayers({ category: "family" })).map((p) => p.text)).toEqual(["a"]);
  });

  it("trims text and category, rejects empty text", async () => {
    const p = await store.createPrayer({ text: "  heal Mum  ", category: "  Family " });
    expect(p).toMatchObject({ text: "heal Mum", category: "Family", status: "open", prayed_count: 0, block_id: null });
    expect((await store.createPrayer({ text: "x", category: "   " })).category).toBeNull();
    await expect(store.createPrayer({ text: "   " })).rejects.toThrow();
  });

  it("createPrayer from a block sets is_prayer and clears the suggestion; delete resets the block", async () => {
    const { note, b1 } = await seed();
    const p = await store.createPrayer({ text: "Lord, heal Mum", block_id: b1.id });
    expect(p.block_id).toBe(b1.id);
    let block = (await store.listBlocks(note.id))[0];
    expect(block).toMatchObject({ is_prayer: true, suggested_prayer: false });
    await store.deletePrayer(p.id);
    block = (await store.listBlocks(note.id))[0];
    expect(block.is_prayer).toBe(false);
    expect(await store.listPrayers()).toEqual([]);
  });

  it("an AI hint alone never creates a prayer, and dismiss clears it", async () => {
    const { note, b1 } = await seed();
    expect(await store.listPrayers()).toEqual([]);
    await store.dismissPrayerSuggestion(b1.id);
    expect((await store.listBlocks(note.id))[0]).toMatchObject({ suggested_prayer: false, is_prayer: false });
    expect(await store.listPrayers()).toEqual([]);
  });

  it("re-reading a page does not re-suggest a block that is already a prayer", async () => {
    const { note, page, b1 } = await seed();
    await store.createPrayer({ text: "x", block_id: b1.id });
    await store.replacePageBlocks(note.id, page.id, [input("Lord, heal Mum", 0, { id: b1.id, suggested_prayer: true })]);
    expect((await store.listBlocks(note.id))[0].suggested_prayer).toBe(false);
  });

  it("answers, reopens (keeping the note) and increments", async () => {
    const p = await store.createPrayer({ text: "a" });
    at("2026-12-07T09:00:00.000Z");
    const done = await store.markAnswered(p.id, " God provided ");
    expect(done).toMatchObject({ status: "answered", answered_at: "2026-12-07T09:00:00.000Z", answer_note: "God provided" });
    const back = await store.reopenPrayer(p.id);
    expect(back).toMatchObject({ status: "open", answered_at: null, answer_note: "God provided" });
    expect((await store.incrementPrayed(p.id)).prayed_count).toBe(1);
    expect((await store.incrementPrayed(p.id)).prayed_count).toBe(2);
    expect((await store.updatePrayer(p.id, { text: " new ", category: "X" }))).toMatchObject({ text: "new", category: "X" });
    await expect(store.markAnswered("missing")).rejects.toThrow();
  });

  it("lists distinct categories with case-insensitive dedupe, sorted", async () => {
    let h = 8;
    for (const c of ["work", "Family", "family", null, "  ", "Church"]) {
      at(`2026-12-06T${String(h++).padStart(2, "0")}:00:00.000Z`);
      await store.createPrayer({ text: "t", category: c });
    }
    expect(await store.listPrayerCategories()).toEqual(["Church", "Family", "work"]);
  });
});

describe("LocalStore verse refs", () => {
  it("replaces a block's refs and lists them per note", async () => {
    const { note, b1, b2 } = await seed();
    await store.setBlockVerseRefs(b1.id, [
      { book: 43, chapter: 3, verse_from: 16, verse_to: 16 },
      { book: 19, chapter: 23, verse_from: 1, verse_to: 999 },
    ]);
    await store.setBlockVerseRefs(b2.id, [{ book: 1, chapter: 1, verse_from: 1, verse_to: 3 }]);
    expect((await store.listVerseRefs(note.id)).map((r) => r.book)).toEqual([1, 19, 43]);
    const next = await store.setBlockVerseRefs(b1.id, [{ book: 66, chapter: 22, verse_from: 20, verse_to: 21 }]);
    expect(next).toHaveLength(1);
    expect(next[0].block_id).toBe(b1.id);
    expect((await store.listVerseRefs(note.id)).map((r) => r.book)).toEqual([1, 66]);
    await store.setBlockVerseRefs(b1.id, []);
    expect((await store.listVerseRefs(note.id)).map((r) => r.book)).toEqual([1]);
  });

  it("validates references and leaves existing refs untouched on failure", async () => {
    const { note, b1 } = await seed();
    await store.setBlockVerseRefs(b1.id, [{ book: 43, chapter: 3, verse_from: 16, verse_to: 16 }]);
    const bad = [
      { book: 0, chapter: 1, verse_from: 1, verse_to: 1 },
      { book: 67, chapter: 1, verse_from: 1, verse_to: 1 },
      { book: 1, chapter: 0, verse_from: 1, verse_to: 1 },
      { book: 1, chapter: 1, verse_from: 0, verse_to: 1 },
      { book: 1, chapter: 1, verse_from: 5, verse_to: 4 },
      { book: 1.5, chapter: 1, verse_from: 1, verse_to: 1 },
    ];
    for (const r of bad) await expect(store.setBlockVerseRefs(b1.id, [r])).rejects.toThrow();
    await expect(store.setBlockVerseRefs("missing", [])).rejects.toThrow();
    expect(await store.listVerseRefs(note.id)).toHaveLength(1);
  });
});

describe("LocalStore onThisDay", () => {
  async function noteOn(title: string, local: Date) {
    at(local.toISOString());
    return store.createNote({ ...base, title });
  }

  it("returns same month/day from earlier years, newest first, excluding the same year", async () => {
    await noteOn("2024", new Date(2024, 11, 6, 12));
    await noteOn("2025", new Date(2025, 11, 6, 9));
    await noteOn("other day", new Date(2025, 11, 7, 12));
    await noteOn("other month", new Date(2025, 10, 6, 12));
    await noteOn("this year", new Date(2026, 11, 6, 8));
    await noteOn("future", new Date(2027, 11, 6, 8));
    const hits = await store.onThisDay(new Date(2026, 11, 6, 20));
    expect(hits.map((x) => x.title)).toEqual(["2025", "2024"]);
  });

  it("handles Feb 29 only on a Feb 29 date, and Feb 28 does not match it", async () => {
    await noteOn("leap", new Date(2024, 1, 29, 12));
    await noteOn("feb28", new Date(2023, 1, 28, 12));
    expect((await store.onThisDay(new Date(2028, 1, 29, 12))).map((x) => x.title)).toEqual(["leap"]);
    expect((await store.onThisDay(new Date(2026, 1, 28, 12))).map((x) => x.title)).toEqual(["feb28"]);
    expect(await store.onThisDay(new Date(2025, 2, 1, 12))).toEqual([]);
  });
});

describe("LocalStore translation and cascades", () => {
  it("defaults to NKJV and stores the choice", async () => {
    expect(await store.getBibleTranslation()).toBe("NKJV");
    await store.setBibleTranslation("ESV");
    expect(await store.getBibleTranslation()).toBe("ESV");
    expect(await store.getSettings()).toMatchObject({ auto_read: false });
  });

  it("deleting a note removes verse refs and nulls prayer block_id, keeping the prayer", async () => {
    const { note, b1, b2 } = await seed();
    const other = await store.createNote({ ...base, title: "Other" });
    const op = await store.savePage({ note_id: other.id, index: 0, strokes: [], width: 1000, height: 1414 });
    const [ob] = await store.replacePageBlocks(other.id, op.id, [input("keep", 0)]);
    await store.setBlockVerseRefs(b1.id, [{ book: 43, chapter: 3, verse_from: 16, verse_to: 16 }]);
    await store.setBlockVerseRefs(b2.id, [{ book: 1, chapter: 1, verse_from: 1, verse_to: 1 }]);
    await store.setBlockVerseRefs(ob.id, [{ book: 2, chapter: 1, verse_from: 1, verse_to: 1 }]);
    const p = await store.createPrayer({ text: "kept", block_id: b1.id });

    await store.deleteNote(note.id);
    expect(await store.listVerseRefs(note.id)).toEqual([]);
    expect(await store.listVerseRefs(other.id)).toHaveLength(1);
    const after = (await store.listPrayers()).find((x) => x.id === p.id);
    expect(after).toMatchObject({ text: "kept", block_id: null });
  });
});
