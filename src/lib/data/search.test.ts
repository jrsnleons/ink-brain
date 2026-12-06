import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { LocalStore } from "./local";
import { matchText, queryTerms } from "./searchUtil";
import type { NoteType } from "./types";

let n = 0;
let store: LocalStore;
beforeEach(() => {
  store = new LocalStore(`search-${n++}`);
});

async function note(title: string, texts: string[], type: NoteType = "quick", video_url?: string) {
  const nt = await store.createNote({ type, title, paper: "sepia", pattern: "lined", video_url });
  const page = await store.savePage({ note_id: nt.id, index: 0, strokes: [], width: 1000, height: 1414 });
  await store.replacePageBlocks(
    nt.id,
    page.id,
    texts.map((text, order) => ({ bbox: null, text, order, suggested_tags: [] })),
  );
  return nt;
}

describe("queryTerms", () => {
  it("folds case and accents, drops punctuation, dedupes", () => {
    expect(queryTerms("  Café, café! (Be-still) ")).toEqual(["cafe", "be", "still"]);
    expect(queryTerms("   ")).toEqual([]);
  });
});

describe("matchText", () => {
  it("wraps matched words and keeps original text", () => {
    expect(matchText("Be still, and know", ["still"])?.snippet).toBe("Be [[still]], and know");
  });
  it("windows long text around the first match", () => {
    const long = Array.from({ length: 100 }, (_, i) => (i === 60 ? "needle" : `w${i}`)).join(" ");
    const s = matchText(long, ["needle"])!.snippet;
    expect(s.startsWith("…")).toBe(true);
    expect(s.endsWith("…")).toBe(true);
    expect(s).toContain("[[needle]]");
    expect(s.split(/\s+/).length).toBeLessThanOrEqual(33);
  });
});

describe("LocalStore.search", () => {
  it("returns nothing for an empty or punctuation-only query", async () => {
    await note("Hello", ["world"]);
    expect(await store.search("")).toEqual([]);
    expect(await store.search("  ?! ")).toEqual([]);
  });

  it("matches prefixes", async () => {
    await note("Psalms", ["Be still, and know that I am God"]);
    const hits = await store.search("sti");
    expect(hits).toHaveLength(1);
    expect(hits[0].snippet).toBe("Be [[still]], and know that I am God");
    expect(hits[0].kind).toBe("block");
    expect(hits[0].block_id).toBeTruthy();
  });

  it("requires every word (AND)", async () => {
    await note("A", ["be still and know"]);
    await note("B", ["be quiet"]);
    const hits = await store.search("be still");
    expect(hits.map((h) => h.note_title)).toEqual(["A"]);
    expect(hits[0].snippet).toBe("[[be]] [[still]] and know");
  });

  it("ignores case and diacritics both ways", async () => {
    await note("Café notes", ["Résumé of the sermon"]);
    expect((await store.search("RESUME"))[0].snippet).toBe("[[Résumé]] of the sermon");
    expect(await store.search("café")).toHaveLength(1);
    expect((await store.search("cafe"))[0].kind).toBe("note");
  });

  it("ranks a title hit above a block hit", async () => {
    await note("Shopping", ["remember the grace of God"]);
    await note("Grace", ["unrelated words here"]);
    const hits = await store.search("grace");
    expect(hits.map((h) => [h.kind, h.note_title])).toEqual([
      ["note", "Grace"],
      ["block", "Shopping"],
    ]);
    expect(hits[0].block_id).toBeNull();
    expect(hits[0].snippet).toBe("[[Grace]]");
  });

  it("breaks ties by recency", async () => {
    await note("Old", ["mercy"]);
    await new Promise((r) => setTimeout(r, 5));
    await note("New", ["mercy"]);
    const hits = await store.search("mercy");
    expect(hits.map((h) => h.note_title)).toEqual(["New", "Old"]);
  });

  it("filters by note type", async () => {
    await note("J", ["peace"], "journal");
    await note("Q", ["peace"], "quick");
    const hits = await store.search("peace", { type: "journal" });
    expect(hits.map((h) => h.note_title)).toEqual(["J"]);
    expect(hits[0].note_type).toBe("journal");
  });

  it("finds video URLs by title hit", async () => {
    await note("", ["be still"], "video", "https://youtu.be/abc123");
    const hits = await store.search("abc123");
    expect(hits).toHaveLength(1);
    expect(hits[0].kind).toBe("note");
  });

  it("respects the limit", async () => {
    for (let i = 0; i < 5; i++) await note(`N${i}`, ["common"]);
    expect(await store.search("common", { limit: 3 })).toHaveLength(3);
  });
});
