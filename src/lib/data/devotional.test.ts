import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { LocalStore } from "./local";
import type { ImportedDevotional } from "./types";

const imp = (over: Partial<ImportedDevotional> = {}): ImportedDevotional => ({
  source_id: "src_1",
  source_url: "https://devo.livingwordnra.com/d/src_1",
  title: "A WIDE SPACE",
  date: "2026-12-06",
  passage_ref: "Psalms 119:41-48",
  passage: [
    {
      ref: { book: 19, chapter: 119, verse_from: 41, verse_to: 48 },
      translation: "ESV",
      label: "Psalm 119:41–48",
      verses: [{ verse: 41, text: "Let your steadfast love come to me" }],
    },
  ],
  questions: ["Q one?", "Q two?", "Q three?"],
  reading: ["Para one.", "Para two."],
  site_prayer: "Lord. Amen.",
  ...over,
});

let n = 0;
let store: LocalStore;
beforeEach(() => {
  store = new LocalStore(`devo-test-${n++}`);
});

describe("LocalStore DevotionalStore", () => {
  it("creates a devotional note with one page per section, in order, with the right heights", async () => {
    const { note, devotional } = await store.createDevotional(imp());
    expect(note).toMatchObject({ type: "devotional", title: "A WIDE SPACE", paper: "sepia", pattern: "dotted" });
    expect(devotional.note_id).toBe(note.id);
    expect(devotional.sections).toEqual([
      { key: "q1", kind: "question", label: "Question 1", page_index: 0 },
      { key: "q2", kind: "question", label: "Question 2", page_index: 1 },
      { key: "q3", kind: "question", label: "Question 3", page_index: 2 },
      { key: "reflect", kind: "reflect", label: "Reflect", page_index: 3 },
      { key: "prayer", kind: "prayer", label: "Prayer", page_index: 4 },
    ]);
    const pages = await store.listPages(note.id);
    expect(pages.map((p) => [p.index, p.width, p.height, p.strokes.length])).toEqual([
      [0, 1000, 700, 0],
      [1, 1000, 700, 0],
      [2, 1000, 700, 0],
      [3, 1000, 1414, 0],
      [4, 1000, 1414, 0],
    ]);
    expect(devotional).toMatchObject({ devo_date: "2026-12-06", application: [], questions: imp().questions, reading: imp().reading });
    expect(devotional.passage[0].translation).toBe("ESV");
  });

  it("honours paper and pattern options", async () => {
    const { note } = await store.createDevotional(imp(), { paper: "black", pattern: "lined" });
    expect(note).toMatchObject({ paper: "black", pattern: "lined" });
  });

  it("detects duplicates: importing the same source again reuses the note", async () => {
    const first = await store.createDevotional(imp());
    expect((await store.findDevotionalBySource("src_1"))?.id).toBe(first.devotional.id);
    expect(await store.findDevotionalBySource("other")).toBeNull();
    const again = await store.createDevotional(imp());
    expect(again.note.id).toBe(first.note.id);
    expect(again.devotional.id).toBe(first.devotional.id);
    expect(await store.listNotes()).toHaveLength(1);
  });

  it("gets by note and lists newest date first", async () => {
    const a = await store.createDevotional(imp({ source_id: "a", date: "2026-12-01" }));
    const b = await store.createDevotional(imp({ source_id: "b", date: "2026-12-05" }));
    await store.createDevotional(imp({ source_id: "c", date: null }));
    expect((await store.getDevotionalByNote(a.note.id))?.source_id).toBe("a");
    expect(await store.getDevotionalByNote("missing")).toBeNull();
    expect((await store.listDevotionals()).map((d) => d.source_id)).toEqual(["b", "a", "c"]);
    expect((await store.listDevotionals(1)).map((d) => d.id)).toEqual([b.devotional.id]);
  });

  it("updates the application list", async () => {
    const { devotional } = await store.createDevotional(imp());
    const next = await store.updateApplication(devotional.id, [
      { id: "1", text: "Call Mom", done: false },
      { id: "2", text: "Read Psalm 119", done: true },
    ]);
    expect(next.application).toHaveLength(2);
    expect((await store.findDevotionalBySource("src_1"))?.application[1]).toEqual({ id: "2", text: "Read Psalm 119", done: true });
    await expect(store.updateApplication("missing", [])).rejects.toThrow();
  });

  it("deleting the note removes its devotional and pages", async () => {
    const { note, devotional } = await store.createDevotional(imp());
    await store.deleteNote(note.id);
    expect(await store.getDevotionalByNote(note.id)).toBeNull();
    expect(await store.findDevotionalBySource("src_1")).toBeNull();
    expect(await store.listPages(note.id)).toEqual([]);
    expect(await store.listDevotionals()).toEqual([]);
    expect(devotional.id).toBeTruthy();
  });

  it("falls back to the passage ref for an empty title", async () => {
    const { note } = await store.createDevotional(imp({ title: "  " }));
    expect(note.title).toBe("Psalms 119:41-48");
  });
});
