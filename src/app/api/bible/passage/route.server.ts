// GET /api/bible/passage?t=NKJV&b=43&c=3&v1=16&v2=17 (v2 optional, 999 = end of chapter).
// Public Bible text, fetched from bolls.life. Server only (see next.config.ts).
import { fetchPassage, Lru, parsePassageParams, PassageError } from "@/lib/bible/passage";
import type { Passage } from "@/lib/bible/types";

export const runtime = "nodejs";

const ALLOWED_ORIGINS = new Set(["https://localhost", "capacitor://localhost", "http://localhost"]);

function corsHeaders(origin: string | null): Record<string, string> {
  const h: Record<string, string> = { Vary: "Origin" };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Allow-Methods"] = "GET, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Access-Control-Max-Age"] = "86400";
  }
  return h;
}

const cache = new Lru<Passage>(300);

export function OPTIONS(request: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(request.headers.get("origin")) });
}

export async function GET(request: Request): Promise<Response> {
  const headers = corsHeaders(request.headers.get("origin"));
  const parsed = parsePassageParams(new URL(request.url).searchParams);
  if ("error" in parsed) return Response.json({ error: parsed.error }, { status: 400, headers });
  const { t, ref } = parsed;
  const key = `${t}:${ref.book}:${ref.chapter}:${ref.verse_from}-${ref.verse_to}`;
  try {
    let passage = cache.get(key);
    if (!passage) {
      passage = await fetchPassage(ref, t, fetch);
      cache.set(key, passage);
    }
    return Response.json(passage, {
      headers: { ...headers, "Cache-Control": "public, s-maxage=2592000, stale-while-revalidate=86400" },
    });
  } catch (e) {
    const status = e instanceof PassageError ? e.status : 502;
    const error = e instanceof PassageError ? e.message : "Bible text unavailable";
    return Response.json({ error }, { status, headers });
  }
}
