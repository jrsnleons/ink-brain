import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalStore } from "./local";

const base = { type: "journal", paper: "sepia", pattern: "lined" } as const;
const bbox = { x: 0, y: 0, w: 10, h: 10 };
const input = (text: string, order: number, id?: string) => ({ id, bbox, text, order, suggested_tags: [] as string[] });
let n = 0;
let store: LocalStore;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-06T10:00:00.000Z"));
  store = new LocalStore(`knowledge-${n++}`);
});
afterEach(() => vi.useRealTimers());

async function seed() {
  const note = await store.createNote({ ...base, title: "Alpha" });
  const page = await store.savePage({ note_id: note.id, index: 0, strokes: [], width: 1000, height: 1414 });
  const [b1, b2] = await store.replacePageBlocks(note.id, page.id, [input("one", 0), input("two", 1)]);
  return { note, page, b1, b2 };
}

describe("LocalStore knowledge", () => {
  it("replacePageBlocks keeps retained ids and tags, drops the rest with tags and links", async () => {
    const { note, page, b1, b2 } = await seed();
    const tag = await store.createTag("faith");
    await store.setBlockTags(b1.id, [tag.id]);
    await store.setBlockTags(b2.id, [tag.id]);
    await store.createLink({ from_block_id: b2.id, to_note_id: note.id, to_block_id: null });
    await store.createLink({ from_block_id: b1.id, to_note_id: null, to_block_id: b2.id });

    const next = await store.replacePageBlocks(note.id, page.id, [
      input("new", 0),
      { ...input("one edited", 1, b1.id), suggested_tags: ["x"] },
    ]);
    expect(next.map((b) => b.text)).toEqual(["new", "one edited"]);
    expect(next[1].id).toBe(b1.id);
    expect(next[1].suggested_tags).toEqual(["x"]);
    expect(next[0].id).not.toBe(b2.id);

    expect(await store.listBlockTags(note.id)).toEqual({ [b1.id]: [tag.id] });
    expect((await store.listTags())[0].count).toBe(1);
    expect(await store.listLinks(note.id)).toEqual([]);
    expect((await store.listBlocks(note.id)).map((b) => b.id)).toEqual(next.map((b) => b.id));
  });

  it("updateBlock patches fields", async () => {
    const { b1 } = await seed();
    const upd = await store.updateBlock(b1.id, { text: "edited", is_prayer: true, suggested_tags: ["a"] });
    expect(upd).toMatchObject({ text: "edited", is_prayer: true, suggested_tags: ["a"] });
    await expect(store.updateBlock("missing", { text: "x" })).rejects.toThrow();
  });

  it("dedupes tags case-insensitively and counts blocks", async () => {
    const { b1, b2 } = await seed();
    const a = await store.createTag("  Hope ");
    const b = await store.createTag("hope");
    expect(b.id).toBe(a.id);
    expect(a.name).toBe("Hope");
    await expect(store.createTag("   ")).rejects.toThrow();
    const z = await store.createTag("Alpha");
    await store.setBlockTags(b1.id, [a.id, z.id]);
    await store.setBlockTags(b2.id, [a.id]);
    expect((await store.listTags()).map((t) => [t.name, t.count])).toEqual([
      ["Alpha", 1],
      ["Hope", 2],
    ]);
  });

  it("treats NFC and NFD spellings, and a dotted capital I, as the same tag (T-1)", async () => {
    const a = await store.createTag("Caf\u00e9");
    const b = await store.createTag("Cafe\u0301");
    expect(b.id).toBe(a.id);
    const c = await store.createTag("cafe");
    expect(c.id).not.toBe(a.id);
    const i1 = await store.createTag("istanbul");
    expect((await store.createTag("\u0130stanbul")).id).toBe(i1.id);
    await expect(store.renameTag(c.id, "Cafe\u0301")).rejects.toThrow();
    expect((await store.listTags()).length).toBe(3);
  });

  it("rejects renaming onto another tag but allows changing case of itself", async () => {
    const a = await store.createTag("one");
    await store.createTag("Two");
    await expect(store.renameTag(a.id, "TWO")).rejects.toThrow();
    expect((await store.renameTag(a.id, "One")).name).toBe("One");
  });

  it("setBlockTags replaces the set and deleteTag removes its block_tags", async () => {
    const { note, b1 } = await seed();
    const a = await store.createTag("a");
    const b = await store.createTag("b");
    await store.setBlockTags(b1.id, [a.id, b.id]);
    await store.setBlockTags(b1.id, [b.id]);
    expect((await store.listBlockTags(note.id))[b1.id]).toEqual([b.id]);
    await store.deleteTag(b.id);
    expect(await store.listBlockTags(note.id)).toEqual({});
    expect((await store.listTags()).map((t) => t.name)).toEqual(["a"]);
  });

  it("listBlocksByTag returns note info, newest note first", async () => {
    const { b1 } = await seed();
    vi.setSystemTime(new Date("2026-12-07T10:00:00.000Z"));
    const note2 = await store.createNote({ type: "freeform", paper: "white", pattern: "blank", title: "Beta" });
    const page2 = await store.savePage({ note_id: note2.id, index: 0, strokes: [], width: 1, height: 1 });
    const [c1] = await store.replacePageBlocks(note2.id, page2.id, [input("c", 0)]);
    const tag = await store.createTag("t");
    await store.setBlockTags(b1.id, [tag.id]);
    await store.setBlockTags(c1.id, [tag.id]);
    const got = await store.listBlocksByTag(tag.id);
    expect(got.map((b) => [b.note_title, b.note_type, b.text])).toEqual([
      ["Beta", "freeform", "c"],
      ["Alpha", "journal", "one"],
    ]);
  });

  it("links need exactly one target", async () => {
    const { note, b1, b2 } = await seed();
    await expect(store.createLink({ from_block_id: b1.id, to_note_id: null, to_block_id: null })).rejects.toThrow();
    await expect(store.createLink({ from_block_id: b1.id, to_note_id: note.id, to_block_id: b2.id })).rejects.toThrow();
    const link = await store.createLink({ from_block_id: b1.id, to_note_id: null, to_block_id: b2.id });
    expect(await store.listLinks(note.id)).toEqual([link]);
    await store.deleteLink(link.id);
    expect(await store.listLinks(note.id)).toEqual([]);
  });

  it("searchNotes matches titles case-insensitively, newest first, and falls back to recent", async () => {
    const a = await store.createNote({ ...base, title: "Sunday Sermon" });
    vi.setSystemTime(new Date("2026-12-06T11:00:00.000Z"));
    const b = await store.createNote({ ...base, title: "sermon ideas" });
    await store.createNote({ ...base, title: "Groceries" });
    expect((await store.searchNotes("SERMON")).map((x) => x.id)).toEqual([b.id, a.id]);
    expect(await store.searchNotes("100%")).toEqual([]);
    expect(await store.searchNotes("", 2)).toHaveLength(2);
  });

  it("settings default and update", async () => {
    expect(await store.getSettings()).toEqual({ ask_before_ai_journal: true, auto_read: false });
    expect(await store.updateSettings({ auto_read: true })).toEqual({ ask_before_ai_journal: true, auto_read: true });
    expect(await store.getSettings()).toEqual({ ask_before_ai_journal: true, auto_read: true });
  });

  it("deleteNote removes blocks, tag rows and links", async () => {
    const { note, b1, b2 } = await seed();
    const other = await store.createNote({ ...base, title: "Other" });
    const opage = await store.savePage({ note_id: other.id, index: 0, strokes: [], width: 1, height: 1 });
    const [ob] = await store.replacePageBlocks(other.id, opage.id, [input("o", 0)]);
    const tag = await store.createTag("t");
    await store.setBlockTags(b1.id, [tag.id]);
    await store.createLink({ from_block_id: b2.id, to_note_id: null, to_block_id: b1.id });
    await store.createLink({ from_block_id: ob.id, to_note_id: note.id, to_block_id: null });
    await store.deleteNote(note.id);
    expect(await store.listBlocks(note.id)).toEqual([]);
    expect((await store.listTags())[0].count).toBe(0);
    expect(await store.listLinks(other.id)).toEqual([]);
    expect(await store.listBlocks(other.id)).toHaveLength(1);
  });
});
