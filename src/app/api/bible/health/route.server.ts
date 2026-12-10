// GET /api/bible/health: fetches John 3:16 (KJV) from bolls.life to check the upstream works.
// The answer is kept for 30 s per server instance and callers are rate limited, so this cannot be used to hammer the upstream.
import { fetchPassage } from "@/lib/bible/passage";
import { clientIp } from "@/lib/devo/http";
import { createRateLimiter } from "@/lib/server/readPage";

export const runtime = "nodejs";

const limiter = createRateLimiter(20, 60_000);
const TTL_MS = 30_000;
let last: { at: number; status: number; body: Record<string, unknown> } | null = null;

export async function GET(request: Request): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  if (!limiter.allow(clientIp(request))) {
    return Response.json({ ok: false, sample: "", error: "Too many requests" }, { status: 429, headers: { ...headers, "Retry-After": "60" } });
  }
  if (last && Date.now() - last.at < TTL_MS) return Response.json(last.body, { status: last.status, headers });
  try {
    const p = await fetchPassage({ book: 43, chapter: 3, verse_from: 16, verse_to: 16 }, "KJV", fetch);
    const sample = p.verses.map((v) => v.text).join(" ");
    last = { at: Date.now(), status: 200, body: { ok: /loved the world/i.test(sample), sample } };
  } catch (e) {
    last = { at: Date.now(), status: 502, body: { ok: false, sample: "", error: e instanceof Error ? e.message : "failed" } };
  }
  return Response.json(last.body, { status: last.status, headers });
}
