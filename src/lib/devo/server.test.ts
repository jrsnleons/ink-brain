import { describe, expect, it, vi } from "vitest";
import { archivePage, devoPage, ID_PAST, ID_TODAY } from "./fixtures";
import { CACHE_PAST, CACHE_SHORT, CACHE_TODAY, createDevoCaches, handleArchive, handleDevo, type DevoDeps, type DevoFetch } from "./server";
import type { ArchiveResponse, DevoResponse } from "./types";

const NOW = new Date("2026-12-06T15:00:00Z");

type Opts = { bolls?: "ok" | "fail"; pages?: Record<string, string>; failSource?: boolean; hang?: boolean };

function makeFetch(o: Opts = {}) {
  const calls: string[] = [];
  const pages: Record<string, string> = {
    "/": devoPage(),
    [`/d/${ID_TODAY}`]: devoPage(),
    [`/d/${ID_PAST}`]: devoPage({ id: ID_PAST, title: "GRACE", date: "2026-12-05", ref: "Philippians 3:4-11" }),
    "/archive?month=2026-12": archivePage(),
    ...o.pages,
  };
  const fn: DevoFetch = async (url, init) => {
    calls.push(url);
    const res = (status: number, body: string, json?: unknown) => ({
      ok: status >= 200 && status < 300,
      status,
      text: async () => body,
      json: async () => json,
    });
    if (url.startsWith("https://bolls.life/")) {
      if (o.bolls === "fail") return res(500, "", null);
      const m = /get-text\/ESV\/(\d+)\/(\d+)\//.exec(url)!;
      return res(200, "", Array.from({ length: 60 }, (_, i) => ({ verse: i + 1, text: `ESV ${m[1]}:${m[2]}:${i + 1}` })));
    }
    if (o.hang) {
      return new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
    }
    if (o.failSource) throw new Error("network down");
    const path = url.replace("https://devo.livingwordnra.com", "");
    if (pages[path]) return res(200, pages[path]);
    return res(307, ""); // the real site redirects unknown ids
  };
  return { fn: vi.fn(fn), calls };
}

const deps = (f: DevoFetch): DevoDeps => ({ fetch: f, now: () => NOW, caches: createDevoCaches() });
const get = (q: string) => new URLSearchParams(q);

describe("handleDevo", () => {
  it("returns today's devotional with ESV text from bolls.life and today cache headers", async () => {
    const { fn, calls } = makeFetch();
    const r = await handleDevo(get(""), deps(fn));
    expect(r.status).toBe(200);
    expect(r.cacheControl).toBe(CACHE_TODAY);
    const b = r.body as DevoResponse;
    expect(b).toMatchObject({
      source_id: ID_TODAY,
      title: "A WIDE SPACE",
      date: "2026-12-06",
      passage_ref: "Psalms 119:41-48",
      attribution: { name: "Living Word NRA", url: "https://devo.livingwordnra.com" },
      passage_error: null,
    });
    expect(b.questions).toHaveLength(2);
    expect(b.passage).toHaveLength(1);
    expect(b.passage[0]).toMatchObject({ translation: "ESV", label: "Psalm 119:41–48" });
    expect(b.passage[0].verses.map((v) => v.verse)).toEqual([41, 42, 43, 44, 45, 46, 47, 48]);
    expect(b.passage[0].verses[0].text).toBe("ESV 19:119:41");
    expect(calls).toContain("https://bolls.life/get-text/ESV/19/119/");
    expect(calls.some((c) => c.includes("/api/"))).toBe(false);
  });

  it("splits a multi-chapter passage into one chunk per chapter", async () => {
    const { fn } = makeFetch({ pages: { "/": devoPage({ ref: "John 3:16-4:2" }) } });
    const b = (await handleDevo(get(""), deps(fn))).body as DevoResponse;
    expect(b.passage.map((p) => p.label)).toEqual(["John 3:16–end", "John 4:1–2"]);
  });

  it("looks a past day up by id with the long cache", async () => {
    const { fn, calls } = makeFetch();
    const r = await handleDevo(get(`id=${ID_PAST}`), deps(fn));
    expect(r.status).toBe(200);
    expect(r.cacheControl).toBe(CACHE_PAST);
    expect((r.body as DevoResponse).title).toBe("GRACE");
    expect(calls).toContain(`https://devo.livingwordnra.com/d/${ID_PAST}`);
  });

  it("looks a date up through the archive month", async () => {
    const { fn, calls } = makeFetch();
    const r = await handleDevo(get("date=2026-12-05"), deps(fn));
    expect((r.body as DevoResponse).source_id).toBe(ID_PAST);
    expect(calls).toContain("https://devo.livingwordnra.com/archive?month=2026-12");
    expect(r.cacheControl).toBe(CACHE_PAST);
  });

  it("404s for a date not in the archive and for an unknown id (site redirects)", async () => {
    const { fn } = makeFetch();
    expect((await handleDevo(get("date=2026-12-20"), deps(fn))).status).toBe(404);
    expect((await handleDevo(get("id=nope_123"), deps(fn))).status).toBe(404);
  });

  it("400s for malformed input", async () => {
    const { fn } = makeFetch();
    expect((await handleDevo(get("id=../etc"), deps(fn))).status).toBe(400);
    expect((await handleDevo(get("date=2026-13-40"), deps(fn))).status).toBe(400);
    expect(fn).not.toHaveBeenCalled();
  });

  it("502s with a friendly message when the site is down", async () => {
    const { fn } = makeFetch({ failSource: true });
    const r = await handleDevo(get(""), deps(fn));
    expect(r.status).toBe(502);
    expect((r.body as { error: string }).error).toMatch(/not reachable/i);
  });

  it("502s when the page layout is unrecognisable", async () => {
    const { fn } = makeFetch({ pages: { "/": devoPage().replace(/aria-labelledby="s-(questions|word)"/g, 'aria-labelledby="x"') } });
    expect((await handleDevo(get(""), deps(fn))).status).toBe(502);
  });

  it("times out a hanging source after 8s", async () => {
    vi.useFakeTimers();
    try {
      const { fn } = makeFetch({ hang: true });
      const p = handleDevo(get(""), deps(fn));
      await vi.advanceTimersByTimeAsync(8100);
      expect((await p).status).toBe(502);
    } finally {
      vi.useRealTimers();
    }
  });

  it("still returns the devotional when bolls.life fails, flagged and cached briefly", async () => {
    const { fn } = makeFetch({ bolls: "fail" });
    const r = await handleDevo(get(""), deps(fn));
    expect(r.status).toBe(200);
    const b = r.body as DevoResponse;
    expect(b.passage).toEqual([]);
    expect(b.passage_error).toMatch(/ESV/);
    expect(r.cacheControl).toBe(CACHE_SHORT);
  });

  it("serves repeat requests from the in-memory cache", async () => {
    const { fn } = makeFetch();
    const d = deps(fn);
    await handleDevo(get(""), d);
    const before = fn.mock.calls.length;
    await handleDevo(get(""), d);
    await handleDevo(get(`id=${ID_TODAY}`), d);
    expect(fn.mock.calls.length).toBe(before);
  });
});

describe("handleArchive", () => {
  it("lists a month with ids and the right cache header", async () => {
    const { fn } = makeFetch();
    const r = await handleArchive(get("month=2026-12"), deps(fn));
    expect(r.status).toBe(200);
    expect(r.cacheControl).toBe(CACHE_TODAY);
    const b = r.body as ArchiveResponse;
    expect(b.month).toBe("2026-12");
    expect(b.entries.map((e) => [e.date, e.id])).toEqual([
      ["2026-12-05", ID_PAST],
      ["2026-12-06", ID_TODAY],
    ]);
  });
  it("defaults to the current month, caches past months for a week and validates", async () => {
    const { fn, calls } = makeFetch({ pages: { "/archive?month=2026-11": archivePage().replace("December 2026", "November 2026") } });
    await handleArchive(get(""), deps(fn));
    expect(calls).toContain("https://devo.livingwordnra.com/archive?month=2026-12");
    expect((await handleArchive(get("month=2026-11"), deps(fn))).cacheControl).toBe(CACHE_PAST);
    expect((await handleArchive(get("month=2026-1"), deps(fn))).status).toBe(400);
  });
});
