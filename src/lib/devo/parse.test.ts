import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { archivePage, DEVO_NO_LD, devoPage, ID_PAST, ID_TODAY } from "./fixtures";
import { decodeEntities, htmlToText, parseArchive, parseDevotional, parseLongDate } from "./parse";

describe("parseDevotional", () => {
  const d = parseDevotional(devoPage(), "https://devo.livingwordnra.com/");

  it("reads title, ref, date and id (id from JSON-LD, so the home page works)", () => {
    expect(d.title).toBe("A WIDE SPACE");
    expect(d.passage_ref).toBe("Psalms 119:41-48");
    expect(d.date).toBe("2026-12-06");
    expect(d.source_id).toBe(ID_TODAY);
    expect(d.source_url).toBe(`https://devo.livingwordnra.com/d/${ID_TODAY}`);
  });

  it("reads numbered questions without the numbering and with entities decoded", () => {
    expect(d.questions).toEqual(["What does the psalmist ask for?", "What does God's word mean to you & why?"]);
  });

  it("reads reading paragraphs as plain text", () => {
    expect(d.reading).toEqual(['First paragraph with "quotes" and a gap.', "Psalms 119 is a long song — really."]);
  });

  it("reads the site prayer and ignores the site's passage text", () => {
    expect(d.site_prayer).toBe("Lord, thank you. Amen.");
    expect(JSON.stringify(d)).not.toContain("Site verse text");
  });

  it("falls back to the url and the header date without JSON-LD, whatever the attribute order", () => {
    const x = parseDevotional(DEVO_NO_LD, "https://devo.livingwordnra.com/d/abc_123");
    expect(x).toMatchObject({
      source_id: "abc_123",
      title: "Plain Title",
      passage_ref: "John 3:16-4:2",
      date: "2026-12-06",
      questions: ["Only question?"],
      reading: ["Just one paragraph."],
      site_prayer: null,
    });
  });

  it("returns empty fields for an unrelated page", () => {
    const x = parseDevotional("<html><body><p>nothing</p></body></html>", "https://devo.livingwordnra.com/");
    expect(x).toMatchObject({ source_id: "", title: "", questions: [], reading: [], date: null, site_prayer: null });
  });
});

describe("parseArchive", () => {
  it("returns date, title and url for each day", () => {
    expect(parseArchive(archivePage())).toEqual([
      { date: "2026-12-05", title: "GRACE & PEACE", url: `https://devo.livingwordnra.com/d/${ID_PAST}` },
      { date: "2026-12-06", title: "A WIDE SPACE", url: `https://devo.livingwordnra.com/d/${ID_TODAY}` },
    ]);
  });
  it("uses the month hint when there is no heading, and returns [] with neither", () => {
    const noHeading = archivePage().replace(/<h2[\s\S]*?<\/h2>/, "");
    expect(parseArchive(noHeading, "2026-12")).toHaveLength(2);
    expect(parseArchive(noHeading)).toEqual([]);
  });
});

describe("text helpers", () => {
  it("decodes named and numeric entities", () => {
    expect(decodeEntities("a&amp;b &#x27;c&#39; &rsquo; &#8212; &bogus;")).toBe("a&b 'c' ’ — &bogus;");
  });
  it("keeps <br> as a newline and collapses spaces", () => {
    expect(htmlToText("a<br/>b  <i>c</i>\n  d<!-- x -->")).toBe("a\nb c d");
  });
  it("parses a long date", () => {
    expect(parseLongDate("Sunday, December 6, 2026")).toBe("2026-12-06");
    expect(parseLongDate("nope")).toBeNull();
  });
});

describe("real saved page (only when present)", () => {
  const path = "/tmp/claude-0/s/681135151102/scratchpad/devo/home.html";
  it.skipIf(!existsSync(path))("parses the saved home page", () => {
    const d = parseDevotional(readFileSync(path, "utf8"), "https://devo.livingwordnra.com/");
    expect(d.title.length).toBeGreaterThan(0);
    expect(d.passage_ref).toMatch(/\d/);
    expect(d.questions.length).toBeGreaterThan(0);
    expect(d.reading.length).toBeGreaterThan(0);
    expect(d.source_id).toMatch(/^\d+_\d+$/);
    expect(d.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
