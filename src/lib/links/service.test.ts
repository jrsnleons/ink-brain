import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { LocalStore } from "@/lib/data/local";
import { foldEdges } from "@/lib/data/linkUtil";
import type { Block, Note } from "@/lib/data/types";
import { matchBlocks } from "@/lib/blocks";
import {
  acceptLinkSuggestion,
  buildTitleIndex,
  createTitleCommitter,
  dismissLinkSuggestion,
  findNoteByTitle,
  findUnlinkedMentions,
  linkBlockToNote,
  linkUnlinkedMention,
  planLinkSync,
  resolveWith,
  rewriteLinksOnRename,
  syncBlockLinks,
  unlinkBlockFromNote,
} from "./service";
import { parseWikilinks } from "./parse";

let n = 0;
let store: LocalStore;
beforeEach(() => {
  store = new LocalStore(`links-${n++}`);
});

const mkNote = (title: string, type: Note["type"] = "quick") =>
  store.createNote({ type, title, paper: "white", pattern: "dotted" });

/** A note with one page and the given paragraphs as blocks. */
async function mkWith(title: string, texts: string[]): Promise<{ note: Note; blocks: Block[] }> {
  const note = await mkNote(title);
  const page = await store.savePage({ note_id: note.id, index: 0, strokes: [], width: 1000, height: 1414 });
  const blocks = await store.replacePageBlocks(
    note.id,
    page.id,
    texts.map((text, i) => ({ bbox: { x: 0, y: i * 40, w: 100, h: 30 }, text, order: i, suggested_tags: [] })),
  );
  return { note, blocks };
}

describe("planLinkSync (pure diff)", () => {
  const resolve = (map: Record<string, string>) => (l: { target: string }) => map[l.target.toLowerCase()] ?? null;
  const plan = (prevText: string, nextText: string, existing: { id: string; to_note_id: string | null }[]) =>
    planLinkSync({
      prevText,
      nextText,
      existing,
      resolve: (l) => resolve({ a: "A", b: "B" })(parseWikilinks(l.raw)[0]),
    });

  it("creates a link for a newly typed wikilink", () => {
    expect(plan("", "see [[A]]", [])).toEqual({ create: ["A"], remove: [] });
  });
  it("does not duplicate an existing row", () => {
    expect(plan("[[A]]", "[[A]] more", [{ id: "l1", to_note_id: "A" }])).toEqual({ create: [], remove: [] });
  });
  it("removes the row when the wikilink is deleted", () => {
    expect(plan("[[A]] [[B]]", "[[B]]", [{ id: "l1", to_note_id: "A" }, { id: "l2", to_note_id: "B" }])).toEqual({ create: [], remove: ["l1"] });
  });
  it("keeps rows the text never produced", () => {
    expect(plan("hello", "hello there", [{ id: "manual", to_note_id: "A" }])).toEqual({ create: [], remove: [] });
  });
  it("unresolved links make no row", () => {
    expect(plan("", "[[Nope]]", [])).toEqual({ create: [], remove: [] });
  });
  it("one row per target however often it is written, aliases included", () => {
    expect(plan("", "[[A]] [[a|x]] [[A#h]]", [])).toEqual({ create: ["A"], remove: [] });
  });
  it("ignores block-to-block rows", () => {
    expect(plan("[[A]]", "", [{ id: "blk", to_note_id: null }])).toEqual({ create: [], remove: [] });
  });
});

describe("title index", () => {
  it("resolves case-insensitively and prefers the newest note", () => {
    const mk = (id: string, title: string): Note => ({ id, title, type: "quick" } as Note);
    const idx = buildTitleIndex([mk("new", "Dup"), mk("old", "dup"), mk("x", "")]);
    expect(resolveWith(idx, { full: "DUP", target: "DUP" })?.id).toBe("new");
    expect(resolveWith(idx, { full: "C# notes", target: "C" })).toBeNull();
    expect(idx.size).toBe(1);
  });
});

describe("syncBlockLinks", () => {
  it("creates, keeps and removes link rows as the text changes", async () => {
    const b = await mkNote("Target B");
    const { blocks } = await mkWith("Source A", ["plain"]);
    const block = blocks[0];

    expect(await syncBlockLinks(store, block, "plain", "see [[target b]] now")).toBe(true);
    let links = await store.listLinks(block.note_id);
    expect(links.map((l) => l.to_note_id)).toEqual([b.id]);

    expect(await syncBlockLinks(store, block, "see [[target b]] now", "see [[Target B|b]] and more")).toBe(false);
    expect(await store.listLinks(block.note_id)).toHaveLength(1);

    expect(await syncBlockLinks(store, block, "see [[Target B|b]] and more", "gone")).toBe(true);
    links = await store.listLinks(block.note_id);
    expect(links).toHaveLength(0);
  });
  it("an unresolved link makes no row, and resolves once the note exists and the block is saved again", async () => {
    const { blocks } = await mkWith("A", ["x"]);
    const block = blocks[0];
    await syncBlockLinks(store, block, "x", "[[Later]]");
    expect(await store.listLinks(block.note_id)).toHaveLength(0);
    const later = await mkNote("Later");
    await syncBlockLinks(store, block, "[[Later]]", "[[Later]] ");
    expect((await store.listLinks(block.note_id)).map((l) => l.to_note_id)).toEqual([later.id]);
  });
  it("never removes a manual link that the text did not produce", async () => {
    const b = await mkNote("B");
    const { blocks } = await mkWith("A", ["x"]);
    await store.createLink({ from_block_id: blocks[0].id, to_note_id: b.id, to_block_id: null });
    await syncBlockLinks(store, blocks[0], "x", "x edited");
    expect(await store.listLinks(blocks[0].note_id)).toHaveLength(1);
  });
});

describe("rename rewriting", () => {
  it("rewrites [[Old]] in blocks of other notes, keeping aliases", async () => {
    const target = await mkNote("Old name");
    const s1 = await mkWith("S1", ["a [[Old name]] b", "untouched"]);
    const s2 = await mkWith("S2", ["[[old NAME|shown]] and [[Other]]"]);
    await syncBlockLinks(store, s1.blocks[0], "", s1.blocks[0].text);
    await syncBlockLinks(store, s2.blocks[0], "", s2.blocks[0].text);

    const changed = await rewriteLinksOnRename(store, target.id, "Old name", "New name");
    expect(changed).toBe(2);
    expect((await store.listBlocks(s1.note.id)).map((b) => b.text)).toEqual(["a [[New name]] b", "untouched"]);
    expect((await store.listBlocks(s2.note.id))[0].text).toBe("[[New name|shown]] and [[Other]]");
  });
  it("does nothing for an empty or unchanged title", async () => {
    const target = await mkNote("Same");
    expect(await rewriteLinksOnRename(store, target.id, "", "X")).toBe(0);
    expect(await rewriteLinksOnRename(store, target.id, "Same", "same")).toBe(0);
  });
  it("only touches blocks that link to this note", async () => {
    const t = await mkNote("Old");
    await mkNote("Old"); // a different note that happens to share the title
    const s = await mkWith("S", ["[[Old]]"]);
    // no link row for this block: left alone
    expect(await rewriteLinksOnRename(store, t.id, "Old", "New")).toBe(0);
    expect((await store.listBlocks(s.note.id))[0].text).toBe("[[Old]]");
  });
});

describe("store-level rename (L-1)", () => {
  it("updateNote alone never rewrites links, so debounced saves cannot corrupt other notes", async () => {
    const a = await mkNote("Sermon notes");
    const b = await mkWith("B", ["Read [[Sermon notes]]"]);
    await syncBlockLinks(store, b.blocks[0], "", b.blocks[0].text);
    // the audit scenario: pauses mid-word save intermediate titles
    await store.updateNote(a.id, { title: "Serm" });
    await store.updateNote(a.id, { title: "" });
    await store.updateNote(a.id, { title: "Sermon notes 2" });
    expect((await store.listBlocks(b.note.id))[0].text).toBe("Read [[Sermon notes]]");
  });

  it("a committed rename rewrites from the last committed title, once", async () => {
    const a = await mkNote("Sermon notes");
    const b = await mkWith("B", ["Read [[Sermon notes]]"]);
    await syncBlockLinks(store, b.blocks[0], "", b.blocks[0].text);
    const c = createTitleCommitter(store, a.id, a.title);
    for (const typed of ["Serm", "", "Sermon notes 2"]) {
      await store.updateNote(a.id, { title: typed });
      // intermediate states are never committed
    }
    expect(await c.commit("Sermon notes 2")).toBe("Sermon notes 2");
    expect((await store.listBlocks(b.note.id))[0].text).toBe("Read [[Sermon notes 2]]");
    expect(await c.commit("Sermon notes 2")).toBeNull();
    expect(c.committed).toBe("Sermon notes 2");
  });

  it("never renames to an empty title and keeps the old committed title as the source", async () => {
    const a = await mkNote("Alpha");
    const b = await mkWith("B", ["see [[Alpha]]"]);
    await syncBlockLinks(store, b.blocks[0], "", b.blocks[0].text);
    const c = createTitleCommitter(store, a.id, "Alpha");
    expect(await c.commit("   ")).toBeNull();
    expect(await c.commit("[[]]")).toBeNull();
    expect(c.committed).toBe("Alpha");
    expect((await store.listBlocks(b.note.id))[0].text).toBe("see [[Alpha]]");
    await store.updateNote(a.id, { title: "Beta" });
    expect(await c.commit("Beta")).toBe("Beta");
    expect((await store.listBlocks(b.note.id))[0].text).toBe("see [[Beta]]");
  });

  it("a committed new title also gives a pending [[New]] its row", async () => {
    const target = await mkNote("Old name");
    const waiting = await mkWith("W", ["see [[Future title]]"]);
    const c = createTitleCommitter(store, target.id, "Old name");
    await store.updateNote(target.id, { title: "Future title" });
    await c.commit("Future title");
    expect((await store.listBacklinks(target.id)).map((x) => x.note_title)).toEqual(["W"]);
    expect(waiting.note.id).toBeTruthy();
  });
});

describe("titles and links (L-2)", () => {
  it("the store turns brackets and pipes in a title into spaces", async () => {
    const n = await mkNote("A|B [x]");
    expect(n.title).toBe("A B x");
    expect((await store.updateNote(n.id, { title: "C]] | [[D" })).title).toBe("C D");
  });
  it("links resolve to notes whose stored title still has the characters (older data)", async () => {
    const legacy = { id: "n1", title: "A|B [x]" } as Note;
    expect(resolveWith(buildTitleIndex([legacy]), { full: "A B x", target: "A B x" })).toBe(legacy);
  });
});

describe("listBacklinks / listNoteEdges", () => {
  it("lists blocks in other notes that link to a note or to one of its blocks", async () => {
    const target = await mkWith("Target", ["first", "second"]);
    const a = await mkWith("From A", ["links to note"]);
    const b = await mkWith("From B", ["links to block"]);
    const self = await mkWith("Self", ["self"]);
    await store.createLink({ from_block_id: a.blocks[0].id, to_note_id: target.note.id, to_block_id: null });
    await store.createLink({ from_block_id: b.blocks[0].id, to_note_id: null, to_block_id: target.blocks[1].id });
    await store.createLink({ from_block_id: target.blocks[0].id, to_note_id: target.note.id, to_block_id: null });
    await store.createLink({ from_block_id: self.blocks[0].id, to_note_id: a.note.id, to_block_id: null });

    const back = await store.listBacklinks(target.note.id);
    expect(back.map((x) => x.block.id).sort()).toEqual([a.blocks[0].id, b.blocks[0].id].sort());
    const toBlock = back.find((x) => x.block.id === b.blocks[0].id)!;
    expect(toBlock.to_block_id).toBe(target.blocks[1].id);
    expect(toBlock.note_title).toBe("From B");
    expect(back.find((x) => x.block.id === a.blocks[0].id)!.to_block_id).toBeNull();
    expect(await store.listBacklinks(self.note.id)).toEqual([]);
  });
  it("one entry per source block, the note link winning over a block link", async () => {
    const t = await mkWith("T", ["x"]);
    const s = await mkWith("S", ["y"]);
    await store.createLink({ from_block_id: s.blocks[0].id, to_note_id: null, to_block_id: t.blocks[0].id });
    await store.createLink({ from_block_id: s.blocks[0].id, to_note_id: t.note.id, to_block_id: null });
    const back = await store.listBacklinks(t.note.id);
    expect(back).toHaveLength(1);
    expect(back[0].to_block_id).toBeNull();
  });
  it("folds links to note-to-note edges", async () => {
    const t = await mkWith("T", ["x"]);
    const s = await mkWith("S", ["a", "b"]);
    await store.createLink({ from_block_id: s.blocks[0].id, to_note_id: t.note.id, to_block_id: null });
    await store.createLink({ from_block_id: s.blocks[1].id, to_note_id: null, to_block_id: t.blocks[0].id });
    await store.createLink({ from_block_id: t.blocks[0].id, to_note_id: t.note.id, to_block_id: null });
    expect(await store.listNoteEdges()).toEqual([{ from_note_id: s.note.id, to_note_id: t.note.id, count: 2 }]);
    expect(foldEdges([{ from: "a", to: null }, { from: null, to: "b" }, { from: "a", to: "a" }])).toEqual([]);
  });
  it("removes backlinks when the source block is replaced", async () => {
    const t = await mkNote("T");
    const s = await mkWith("S", ["y"]);
    await store.createLink({ from_block_id: s.blocks[0].id, to_note_id: t.id, to_block_id: null });
    const page = (await store.listPages(s.note.id))[0];
    await store.replacePageBlocks(s.note.id, page.id, []);
    expect(await store.listBacklinks(t.id)).toEqual([]);
  });
});

describe("suggestions", () => {
  it("matchBlocks turns written brackets into suggestions, not links", () => {
    const [b] = matchBlocks([], [
      { bbox: { x: 0, y: 0, w: 10, h: 10 }, text: "Notes from [[Sermon notes]]", suggested_tags: [], links: ["Sermon notes", "Romans"] },
    ]);
    expect(b.text).toBe("Notes from Sermon notes");
    expect(b.suggested_links).toEqual(["Sermon notes", "Romans"]);
  });
  it("replacePageBlocks stores suggested_links (default empty)", async () => {
    const { blocks } = await mkWith("A", ["x"]);
    expect(blocks[0].suggested_links).toEqual([]);
    const page = (await store.listPages(blocks[0].note_id))[0];
    const [again] = await store.replacePageBlocks(blocks[0].note_id, page.id, [
      { id: blocks[0].id, bbox: null, text: "x", order: 0, suggested_tags: [], suggested_links: ["T"] },
    ]);
    expect(again.suggested_links).toEqual(["T"]);
    expect((await store.listBlocks(again.note_id))[0].suggested_links).toEqual(["T"]);
  });
  it("accepting links an existing note, writes [[Title]] and clears the suggestion", async () => {
    const target = await mkNote("Sermon notes");
    const { blocks } = await mkWith("A", ["Notes from sermon notes today"]);
    const block = await store.updateBlock(blocks[0].id, { suggested_links: ["Sermon notes", "Other"] });
    const r = await acceptLinkSuggestion(store, block, "Sermon notes");
    expect(r.created).toBe(false);
    expect(r.text).toBe("Notes from [[Sermon notes|sermon notes]] today");
    const [after] = await store.listBlocks(block.note_id);
    expect(after.text).toBe(r.text);
    expect(after.suggested_links).toEqual(["Other"]);
    expect((await store.listLinks(block.note_id)).map((l) => l.to_note_id)).toEqual([target.id]);
  });
  it("accepting a missing title creates a quick note and appends the link", async () => {
    const { blocks } = await mkWith("A", ["nothing to wrap"]);
    const block = await store.updateBlock(blocks[0].id, { suggested_links: ["Brand new"] });
    const r = await acceptLinkSuggestion(store, block, "Brand new");
    expect(r.created).toBe(true);
    expect(r.note.type).toBe("quick");
    expect(r.note.pattern).toBe("dotted");
    expect(r.text).toBe("nothing to wrap [[Brand new]]");
    expect((await findNoteByTitle(store, "brand NEW"))?.id).toBe(r.note.id);
    expect(await store.listLinks(block.note_id)).toHaveLength(1);
  });
  it("dismissing removes only that suggestion and creates nothing", async () => {
    const { blocks } = await mkWith("A", ["x"]);
    const block = await store.updateBlock(blocks[0].id, { suggested_links: ["A1", "B1"] });
    await dismissLinkSuggestion(store, block, "a1");
    const [after] = await store.listBlocks(block.note_id);
    expect(after.suggested_links).toEqual(["B1"]);
    expect(await store.listLinks(block.note_id)).toHaveLength(0);
  });
});

describe("block actions", () => {
  it("linkBlockToNote appends [[Title]] to the text and creates the row once", async () => {
    const target = await mkNote("Target");
    const { blocks } = await mkWith("A", ["ink only text"]);
    const text = await linkBlockToNote(store, blocks[0], target);
    expect(text).toBe("ink only text [[Target]]");
    await linkBlockToNote(store, { ...blocks[0], text }, target);
    expect(await store.listLinks(blocks[0].note_id)).toHaveLength(1);
    expect((await store.listBlocks(blocks[0].note_id))[0].text).toBe("ink only text [[Target]]");
  });
  it("unlinkBlockFromNote removes the row and the brackets", async () => {
    const target = await mkNote("Target");
    const { blocks } = await mkWith("A", ["see [[Target]]"]);
    await syncBlockLinks(store, blocks[0], "", blocks[0].text);
    const [link] = await store.listLinks(blocks[0].note_id);
    await unlinkBlockFromNote(store, blocks[0], link, target.title);
    expect(await store.listLinks(blocks[0].note_id)).toHaveLength(0);
    expect((await store.listBlocks(blocks[0].note_id))[0].text).toBe("see Target");
  });
});

describe("unlinked mentions", () => {
  it("finds plain mentions in other notes and links one on request", async () => {
    const target = await mkNote("Prayer wall");
    const plain = await mkWith("Plain", ["I like the prayer wall idea", "unrelated"]);
    await mkWith("Linked", ["see [[Prayer wall]] for more"]);
    const self = await mkWith("Prayer wall copy", ["prayer wall itself"]);
    void self;
    // Link row for the already-linked block.
    const linked = (await store.search("prayer wall", { limit: 20 })).find((h) => h.note_title === "Linked")!;
    await store.createLink({ from_block_id: linked.block_id!, to_note_id: target.id, to_block_id: null });

    const found = await findUnlinkedMentions(store, store, target);
    const titles = found.map((f) => f.note_title).sort();
    expect(titles).toEqual(["Plain", "Prayer wall copy"]);
    const hit = found.find((f) => f.note_title === "Plain")!;
    expect(hit.mentions[0].matched).toBe("prayer wall");

    const text = await linkUnlinkedMention(store, hit.block, target);
    expect(text).toBe("I like the [[Prayer wall|prayer wall]] idea");
    expect((await store.listBlocks(plain.note.id))[0].text).toBe(text);
    expect((await store.listBacklinks(target.id)).map((b) => b.note_title)).toContain("Plain");
    const again = await findUnlinkedMentions(store, store, target);
    expect(again.map((f) => f.note_title)).toEqual(["Prayer wall copy"]);
  });
  it("skips untitled notes and one-letter titles", async () => {
    const t = await mkNote("");
    expect(await findUnlinkedMentions(store, store, t)).toEqual([]);
    expect(await findUnlinkedMentions(store, store, { id: "x", title: "A" })).toEqual([]);
  });
});
