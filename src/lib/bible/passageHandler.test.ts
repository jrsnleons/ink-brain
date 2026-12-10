import { describe, expect, it } from "vitest";
import { parsePassageParams, type FetchLike } from "./passage";
import { createPassageCaches, handlePassage, FAILURE_TTL_MS } from "./passageHandler";
import { createRateLimiter } from "@/lib/server/readPage";

const chapter = Array.from({ length: 30 }, (_, i) => ({ verse: i + 1, text: `Verse ${i + 1}` }));

function setup(opts: { limit?: number; fail?: boolean } = {}) {
  let calls = 0;
  const fetchFn: FetchLike = async () => {
    calls++;
    if (opts.fail) return { ok: false, status: 500, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => chapter };
  };
  let t = 1_000_000;
  const deps = {
    fetch: fetchFn,
    caches: createPassageCaches(),
    limiter: createRateLimiter(opts.limit ?? 60, 60_000, () => t),
    now: () => t,
  };
  return { deps, calls: () => calls, advance: (ms: number) => void (t += ms) };
}
const q = (s: string) => new URLSearchParams(s);

describe("verse limits (R-1)", () => {
  it("rejects verses above 200 but keeps 999 as end of chapter", () => {
    expect(parsePassageParams(q("t=KJV&b=43&c=3&v1=9999&v2=9999"))).toHaveProperty("error");
    expect(parsePassageParams(q("t=KJV&b=43&c=3&v1=201"))).toHaveProperty("error");
    expect(parsePassageParams(q("t=KJV&b=43&c=3&v1=1&v2=500"))).toHaveProperty("error");
    expect(parsePassageParams(q("t=KJV&b=19&c=119&v1=176"))).not.toHaveProperty("error");
    expect(parsePassageParams(q("t=KJV&b=43&c=3&v1=1&v2=999"))).not.toHaveProperty("error");
  });
});

describe("handlePassage (R-1)", () => {
  it("serves different ranges of one chapter from a single upstream request", async () => {
    const { deps, calls } = setup();
    const a = await handlePassage(q("t=KJV&b=43&c=3&v1=16&v2=17"), "1.1.1.1", deps);
    const b = await handlePassage(q("t=KJV&b=43&c=3&v1=1&v2=2"), "1.1.1.1", deps);
    const c = await handlePassage(q("t=KJV&b=43&c=3&v1=5&v2=999"), "1.1.1.1", deps);
    expect(a.status).toBe(200);
    expect((a.body as { verses: unknown[] }).verses).toHaveLength(2);
    expect(b.status).toBe(200);
    expect(c.status).toBe(200);
    expect(calls()).toBe(1);
  });

  it("an out-of-range verse in a cached chapter is a 404 without another upstream request", async () => {
    const { deps, calls } = setup();
    await handlePassage(q("t=KJV&b=43&c=3&v1=1"), "ip", deps);
    const r = await handlePassage(q("t=KJV&b=43&c=3&v1=150"), "ip", deps);
    expect(r.status).toBe(404);
    expect(calls()).toBe(1);
  });

  it("a flood of invalid or unknown ranges never reaches the upstream more than once per chapter", async () => {
    const { deps, calls } = setup();
    for (let v = 31; v < 200; v++) await handlePassage(q(`t=KJV&b=43&c=3&v1=${v}`), "ip", deps);
    for (let v = 1000; v < 1100; v++) await handlePassage(q(`t=KJV&b=43&c=3&v1=${v}`), "ip", deps);
    expect(calls()).toBe(1);
  });

  it("limits requests per IP with a 429 and Retry-After, per IP", async () => {
    const { deps } = setup({ limit: 3 });
    for (let i = 0; i < 3; i++) expect((await handlePassage(q("t=KJV&b=43&c=3&v1=1"), "a", deps)).status).toBe(200);
    const r = await handlePassage(q("t=KJV&b=43&c=3&v1=1"), "a", deps);
    expect(r.status).toBe(429);
    expect("retryAfter" in r && r.retryAfter).toBe(60);
    expect((await handlePassage(q("t=KJV&b=43&c=3&v1=1"), "b", deps)).status).toBe(200);
  });

  it("caches an upstream failure briefly so a retry loop does not hammer bolls.life", async () => {
    const { deps, calls, advance } = setup({ fail: true });
    expect((await handlePassage(q("t=KJV&b=43&c=3&v1=1"), "ip", deps)).status).toBe(502);
    expect((await handlePassage(q("t=KJV&b=43&c=3&v1=2"), "ip", deps)).status).toBe(502);
    expect(calls()).toBe(1);
    advance(FAILURE_TTL_MS + 1);
    await handlePassage(q("t=KJV&b=43&c=3&v1=3"), "ip", deps);
    expect(calls()).toBe(2);
  });

  it("bad parameters are 400 and cost no rate-limit slot", async () => {
    const { deps } = setup({ limit: 1 });
    expect((await handlePassage(q("t=NOPE&b=43&c=3&v1=1"), "ip", deps)).status).toBe(400);
    expect((await handlePassage(q("t=KJV&b=43&c=3&v1=1"), "ip", deps)).status).toBe(200);
  });
});
