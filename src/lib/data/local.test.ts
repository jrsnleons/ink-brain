import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalStore } from "./local";
import type { Stroke } from "@/lib/ink/types";

const stroke = (id: string): Stroke => ({
  id,
  tool: "pen",
  color: "#000",
  size: 3,
  points: [{ x: 1, y: 2, pressure: 0.5, t: 0 }],
});

const base = { type: "journal", paper: "sepia", pattern: "lined" } as const;
let n = 0;
let store: LocalStore;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-06T10:00:00.000Z"));
  store = new LocalStore(`test-${n++}`);
});
afterEach(() => vi.useRealTimers());

describe("LocalStore", () => {
  it("creates and reads a note", async () => {
    const note = await store.createNote({ ...base, title: "Hello" });
    expect(note.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(note.notebook_id).toBeNull();
    expect(note.video_url).toBeNull();
    expect(note.created_at).toBe("2026-12-06T10:00:00.000Z");
    expect(await store.getNote(note.id)).toEqual(note);
    expect(await store.getNote("missing")).toBeNull();
  });

  it("keeps a video note's layout; a note without one is a page (null)", async () => {
    const plain = await store.createNote({ ...base, title: "Plain" });
    expect(plain.layout).toBeNull();
    const free = await store.createNote({ ...base, type: "video", title: "Free", video_url: "https://youtu.be/dQw4w9WgXcQ", layout: "freeform" });
    expect(free.layout).toBe("freeform");
    expect((await store.getNote(free.id))?.layout).toBe("freeform");
    expect((await store.listNotes()).map((n) => n.layout).sort()).toEqual(["freeform", null]);
  });

  it("upserts pages by (note_id, index)", async () => {
    const note = await store.createNote({ ...base, title: "A" });
    const first = await store.savePage({ note_id: note.id, index: 0, strokes: [stroke("a")], width: 1000, height: 1414 });
    const second = await store.savePage({ note_id: note.id, index: 0, strokes: [stroke("a"), stroke("b")], width: 1000, height: 1414 });
    expect(second.id).toBe(first.id);
    const pages = await store.listPages(note.id);
    expect(pages).toHaveLength(1);
    expect(pages[0].strokes).toHaveLength(2);
    await store.savePage({ note_id: note.id, index: 1, strokes: [], width: 1000, height: 1414 });
    expect((await store.listPages(note.id)).map((p) => p.index)).toEqual([0, 1]);
  });

  it("lists notes by updated_at desc and savePage bumps the note", async () => {
    const a = await store.createNote({ ...base, title: "A" });
    vi.setSystemTime(new Date("2026-12-06T10:01:00.000Z"));
    const b = await store.createNote({ ...base, title: "B" });
    expect((await store.listNotes()).map((x) => x.title)).toEqual(["B", "A"]);
    vi.setSystemTime(new Date("2026-12-06T10:02:00.000Z"));
    await store.savePage({ note_id: a.id, index: 0, strokes: [], width: 1000, height: 1414 });
    expect((await store.listNotes()).map((x) => x.title)).toEqual(["A", "B"]);
    expect(await store.listNotes({ limit: 1 })).toHaveLength(1);
    expect(b.id).not.toBe(a.id);
  });

  it("filters notes by notebook", async () => {
    const nb = await store.createNotebook({ name: "Sermons", default_paper: "white", default_pattern: "grid" });
    await store.createNote({ ...base, title: "In", notebook_id: nb.id });
    await store.createNote({ ...base, title: "Out" });
    expect((await store.listNotes({ notebookId: nb.id })).map((x) => x.title)).toEqual(["In"]);
    expect(await store.listNotebooks()).toEqual([nb]);
  });

  it("updates a note and bumps updated_at", async () => {
    const note = await store.createNote({ ...base, title: "Old" });
    vi.setSystemTime(new Date("2026-12-06T11:00:00.000Z"));
    const updated = await store.updateNote(note.id, { title: "New", paper: "black" });
    expect(updated.title).toBe("New");
    expect(updated.paper).toBe("black");
    expect(updated.pattern).toBe("lined");
    expect(updated.created_at).toBe(note.created_at);
    expect(updated.updated_at).toBe("2026-12-06T11:00:00.000Z");
    await expect(store.updateNote("missing", { title: "x" })).rejects.toThrow();
  });

  it("deleteNote removes its pages but not other notes' pages", async () => {
    const a = await store.createNote({ ...base, title: "A" });
    const b = await store.createNote({ ...base, title: "B" });
    await store.savePage({ note_id: a.id, index: 0, strokes: [], width: 1000, height: 1414 });
    await store.savePage({ note_id: a.id, index: 1, strokes: [], width: 1000, height: 1414 });
    await store.savePage({ note_id: b.id, index: 0, strokes: [], width: 1000, height: 1414 });
    await store.deleteNote(a.id);
    expect(await store.getNote(a.id)).toBeNull();
    expect(await store.listPages(a.id)).toEqual([]);
    expect(await store.listPages(b.id)).toHaveLength(1);
  });
});
