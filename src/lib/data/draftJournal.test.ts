import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearDraft, listDrafts, readDraft, replayDrafts, stashDraft } from "./draftJournal";

class MemoryStorage {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

beforeEach(() => {
  (globalThis as unknown as { window: unknown }).window = { localStorage: new MemoryStorage() };
});
afterEach(() => {
  delete (globalThis as unknown as { window?: unknown }).window;
});

describe("draft journal (D-2)", () => {
  it("keeps an edit typed inside the debounce window so a reload can replay it", async () => {
    stashDraft("title", "n1", "Half typed ti");
    stashDraft("block", "b1", "paragraph text");
    stashDraft("app", "d1", [{ id: "a", text: "Call Sam", done: false }]);
    // "reload": a fresh start finds the drafts and writes them
    const written: Array<[string, string, unknown]> = [];
    const n = await replayDrafts({
      title: async (id, v) => void written.push(["title", id, v]),
      block: async (id, v) => void written.push(["block", id, v]),
      app: async (id, v) => void written.push(["app", id, v]),
    });
    expect(n).toBe(3);
    expect(written).toContainEqual(["title", "n1", "Half typed ti"]);
    expect(written).toContainEqual(["block", "b1", "paragraph text"]);
    expect(listDrafts("title")).toEqual([]);
  });

  it("a successful save clears the draft, but not a newer one typed meanwhile", () => {
    stashDraft("block", "b1", "old");
    stashDraft("block", "b1", "newer");
    clearDraft("block", "b1", "old");
    expect(readDraft("block", "b1")).toBe("newer");
    clearDraft("block", "b1", "newer");
    expect(readDraft("block", "b1")).toBeUndefined();
  });

  it("a draft whose write fails is kept for the next start", async () => {
    stashDraft("title", "gone", "x");
    const n = await replayDrafts({
      title: async () => {
        throw new Error("offline");
      },
    });
    expect(n).toBe(0);
    expect(readDraft("title", "gone")).toBe("x");
  });

  it("never throws when storage is unavailable", () => {
    delete (globalThis as unknown as { window?: unknown }).window;
    expect(() => stashDraft("title", "n", "x")).not.toThrow();
    expect(readDraft("title", "n")).toBeUndefined();
    expect(listDrafts("title")).toEqual([]);
  });
});
