// GET /api/bible/health: fetches John 3:16 (KJV) from bolls.life to check the upstream works.
import { fetchPassage } from "@/lib/bible/passage";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  try {
    const p = await fetchPassage({ book: 43, chapter: 3, verse_from: 16, verse_to: 16 }, "KJV", fetch);
    const sample = p.verses.map((v) => v.text).join(" ");
    return Response.json({ ok: /loved the world/i.test(sample), sample }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json(
      { ok: false, sample: "", error: e instanceof Error ? e.message : "failed" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
