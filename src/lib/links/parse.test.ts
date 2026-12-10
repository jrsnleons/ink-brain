import { describe, expect, it } from "vitest";
import {
  appendWikilink,
  candidatesOf,
  ensureWikilink,
  findMentions,
  formatWikilink,
  hasWikilinks,
  linkMention,
  linkTargets,
  linksTo,
  normTitle,
  parseWikilinks,
  rewriteLinkTitle,
  sanitizeTitle,
  segmentText,
  splitReadLinks,
  unlinkTitle,
} from "./parse";

const targets = (t: string) => parseWikilinks(t).map((l) => l.target);

describe("parseWikilinks", () => {
  it("finds a plain link with positions", () => {
    const [l] = parseWikilinks("see [[Sermon notes]] today");
    expect(l.target).toBe("Sermon notes");
    expect(l.start).toBe(4);
    expect(l.end).toBe(20);
    expect(l.raw).toBe("[[Sermon notes]]");
    expect(l.alias).toBeNull();
    expect(l.display).toBe("Sermon notes");
  });
  it("reads an alias", () => {
    const [l] = parseWikilinks("[[Sermon notes|last Sunday]]");
    expect(l.target).toBe("Sermon notes");
    expect(l.alias).toBe("last Sunday");
    expect(l.display).toBe("last Sunday");
  });
  it("ignores an empty alias", () => {
    const [l] = parseWikilinks("[[A|]]");
    expect(l.alias).toBeNull();
    expect(l.display).toBe("A");
  });
  it("tolerates a #heading suffix and keeps it", () => {
    const [l] = parseWikilinks("[[Romans#Chapter 8]]");
    expect(l.target).toBe("Romans");
    expect(l.heading).toBe("Chapter 8");
    expect(l.suffix).toBe("#Chapter 8");
    expect(l.full).toBe("Romans#Chapter 8");
  });
  it("tolerates a #^block suffix", () => {
    const [l] = parseWikilinks("[[Romans#^abc123|the verse]]");
    expect(l.target).toBe("Romans");
    expect(l.blockRef).toBe("abc123");
    expect(l.heading).toBeNull();
    expect(l.alias).toBe("the verse");
  });
  it("keeps the whole target as a candidate when it contains #", () => {
    const [l] = parseWikilinks("[[C# notes]]");
    expect(candidatesOf(l)).toEqual(["C# notes", "C"]);
    expect(candidatesOf(parseWikilinks("[[Plain]]")[0])).toEqual(["Plain"]);
  });
  it("finds several links in one block", () => {
    expect(targets("[[A]] and [[B|b]] then [[C]].")).toEqual(["A", "B", "C"]);
  });
  it("trims spaces inside the brackets", () => {
    expect(targets("[[  Spaced out  ]]")).toEqual(["Spaced out"]);
  });
  it("skips an empty link", () => {
    expect(parseWikilinks("[[]] and [[ ]] and [[|alias]]")).toEqual([]);
  });
  it("skips an escaped opener", () => {
    expect(parseWikilinks("\\[[Not a link]]")).toEqual([]);
    expect(targets("\\[[no]] but [[yes]]")).toEqual(["yes"]);
  });
  it("treats an escaped backslash before a link as a link", () => {
    expect(targets("\\\\[[yes]]")).toEqual(["yes"]);
  });
  it("unescapes brackets and pipes inside a target", () => {
    const [l] = parseWikilinks("[[a\\|b]]");
    expect(l.target).toBe("a|b");
    expect(l.alias).toBeNull();
  });
  it("uses the innermost link of a nested pair", () => {
    expect(targets("[[outer [[inner]] tail]]")).toEqual(["inner"]);
  });
  it("handles triple brackets", () => {
    const [l] = parseWikilinks("[[[A]]]");
    expect(l.target).toBe("A");
    expect(l.start).toBe(1);
  });
  it("does not span lines", () => {
    expect(parseWikilinks("[[broken\nlink]]")).toEqual([]);
    expect(targets("[[broken\nlink]] and [[ok]]")).toEqual(["ok"]);
  });
  it("ignores an unterminated link", () => {
    expect(parseWikilinks("start [[never closed")).toEqual([]);
    expect(parseWikilinks("single [brackets] only")).toEqual([]);
  });
  it("allows a single bracket inside a title", () => {
    expect(targets("[[a [b] c]]")).toEqual(["a [b] c"]);
  });
  it("handles a link at the very start and end", () => {
    expect(targets("[[A]]")).toEqual(["A"]);
    expect(parseWikilinks("[[A]]")[0].end).toBe(5);
  });
  it("handles unicode and punctuation titles", () => {
    expect(targets("[[Café — plans]] and [[祈り]]")).toEqual(["Café — plans", "祈り"]);
  });
});

describe("helpers", () => {
  it("hasWikilinks", () => {
    expect(hasWikilinks("a [[b]]")).toBe(true);
    expect(hasWikilinks("a [b]")).toBe(false);
    expect(hasWikilinks("a [[]]")).toBe(false);
  });
  it("segmentText splits into text and links", () => {
    const s = segmentText("a [[B|x]] c");
    expect(s.map((x) => x.type)).toEqual(["text", "link", "text"]);
    expect(segmentText("plain")).toEqual([{ type: "text", text: "plain" }]);
    expect(segmentText("")).toEqual([]);
  });
  it("linkTargets dedupes case-insensitively", () => {
    expect(linkTargets("[[Alpha]] [[alpha]] [[Beta|b]] [[ALPHA#h]]")).toEqual(["Alpha", "Beta"]);
  });
  it("normTitle and sanitizeTitle", () => {
    expect(normTitle("  Hello   World ")).toBe("hello world");
    expect(sanitizeTitle("a [b] | c\nd")).toBe("a b c d");
  });
  it("formatWikilink writes alias only when it differs", () => {
    expect(formatWikilink("A")).toBe("[[A]]");
    expect(formatWikilink("A", "A")).toBe("[[A]]");
    expect(formatWikilink("A", "other")).toBe("[[A|other]]");
    expect(formatWikilink("a [b]")).toBe("[[a b]]");
    expect(formatWikilink("")).toBe("[[Untitled]]");
  });
  it("linksTo is case-insensitive", () => {
    expect(linksTo("x [[Sermon Notes]]", "sermon notes")).toBe(true);
    expect(linksTo("x [[Sermon Notes#h]]", "Sermon notes")).toBe(true);
    expect(linksTo("x [[Other]]", "Sermon notes")).toBe(false);
  });
});

describe("rewriteLinkTitle (rename)", () => {
  it("renames every link and keeps the alias", () => {
    expect(rewriteLinkTitle("[[Old]] and [[old|shown]] and [[Other]]", "Old", "New")).toBe("[[New]] and [[New|shown]] and [[Other]]");
  });
  it("keeps the #heading", () => {
    expect(rewriteLinkTitle("[[Old#Part]]", "Old", "New")).toBe("[[New#Part]]");
  });
  it("leaves text alone when nothing matches or the new title is empty", () => {
    expect(rewriteLinkTitle("[[Other]]", "Old", "New")).toBe("[[Other]]");
    expect(rewriteLinkTitle("[[Old]]", "Old", "  ")).toBe("[[Old]]");
  });
  it("renames a whole-target match that contains #", () => {
    expect(rewriteLinkTitle("[[C# notes]]", "C# notes", "Sharp notes")).toBe("[[Sharp notes]]");
  });
  it("sanitises the new title", () => {
    expect(rewriteLinkTitle("[[Old]]", "Old", "a [b]")).toBe("[[a b]]");
  });
});

describe("unlinkTitle / appendWikilink / ensureWikilink", () => {
  it("unwraps links to the title", () => {
    expect(unlinkTitle("see [[Sermon notes]] and [[Sermon notes|it]] and [[X]]", "sermon notes")).toBe("see Sermon notes and it and [[X]]");
  });
  it("appends once", () => {
    expect(appendWikilink("hello", "Note")).toBe("hello [[Note]]");
    expect(appendWikilink("hello [[Note]]", "note")).toBe("hello [[Note]]");
    expect(appendWikilink("", "Note")).toBe("[[Note]]");
    expect(appendWikilink("hello  \n", "Note")).toBe("hello [[Note]]");
  });
  it("ensureWikilink wraps the first plain mention", () => {
    expect(ensureWikilink("Notes from Sermon notes today", "Sermon notes")).toBe("Notes from [[Sermon notes]] today");
    expect(ensureWikilink("notes from sermon NOTES", "Sermon notes")).toBe("notes from [[Sermon notes|sermon NOTES]]");
    expect(ensureWikilink("nothing here", "Sermon notes")).toBe("nothing here [[Sermon notes]]");
    expect(ensureWikilink("already [[Sermon notes]]", "Sermon notes")).toBe("already [[Sermon notes]]");
  });
});

describe("findMentions / linkMention (unlinked mentions)", () => {
  it("matches whole words, case-insensitively", () => {
    expect(findMentions("Prayer list and prayers and PRAYER", "prayer").map((m) => m.matched)).toEqual(["Prayer", "PRAYER"]);
  });
  it("ignores text inside links", () => {
    expect(findMentions("[[Prayer]] and prayer", "Prayer")).toHaveLength(1);
    expect(findMentions("[[Prayer|prayer]]", "Prayer")).toHaveLength(0);
  });
  it("lets spaces in the title match any whitespace", () => {
    expect(findMentions("my sermon   notes here", "Sermon notes")).toHaveLength(1);
  });
  it("is safe with regex characters and tiny titles", () => {
    expect(findMentions("a (b) c", "(b)")).toHaveLength(1);
    expect(findMentions("C++ is fun", "C++")).toHaveLength(1);
    expect(findMentions("x", "x")).toEqual([]);
    expect(findMentions("anything", "")).toEqual([]);
  });
  it("linkMention rewrites exactly one occurrence", () => {
    const text = "Pray for Ana. pray for Ben.";
    const [first, second] = findMentions(text, "pray");
    expect(linkMention(text, second, "Pray")).toBe("Pray for Ana. [[Pray|pray]] for Ben.");
    expect(linkMention(text, first, "Pray")).toBe("[[Pray]] for Ana. pray for Ben.");
  });
});

describe("splitReadLinks (handwriting reader output)", () => {
  it("turns written brackets into plain text and reports the titles", () => {
    expect(splitReadLinks("Notes from [[Sermon notes]] today")).toEqual({ text: "Notes from Sermon notes today", links: ["Sermon notes"] });
  });
  it("uses the alias as the visible text", () => {
    expect(splitReadLinks("see [[Sermon notes|last week]]")).toEqual({ text: "see last week", links: ["Sermon notes"] });
  });
  it("merges the model's list, strips stray brackets and dedupes", () => {
    const r = splitReadLinks("[[A]] and b", ["[[A]]", "b", "  ", "a"]);
    expect(r.links).toEqual(["A", "b"]);
  });
  it("caps the list at five", () => {
    const r = splitReadLinks("x", ["1", "2", "3", "4", "5", "6"]);
    expect(r.links).toHaveLength(5);
  });
  it("leaves text without brackets alone", () => {
    expect(splitReadLinks("plain", [])).toEqual({ text: "plain", links: [] });
  });
});
