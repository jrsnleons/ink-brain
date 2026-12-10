// GET /api/bible/passage?t=NKJV&b=43&c=3&v1=16&v2=17 (v2 optional, 999 = end of chapter).
// Public Bible text, fetched from bolls.life. Server only (see next.config.ts).
import type { FetchLike } from "@/lib/bible/passage";
import { createPassageCaches, handlePassage } from "@/lib/bible/passageHandler";
import { clientIp } from "@/lib/devo/http";
import { createRateLimiter } from "@/lib/server/readPage";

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

const caches = createPassageCaches();
/** 60 requests per minute per IP, per server instance (same as the devo routes). */
const limiter = createRateLimiter(60, 60_000);

export function OPTIONS(request: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(request.headers.get("origin")) });
}

export async function GET(request: Request): Promise<Response> {
  const headers = corsHeaders(request.headers.get("origin"));
  const r = await handlePassage(new URL(request.url).searchParams, clientIp(request), {
    fetch: fetch as unknown as FetchLike,
    caches,
    limiter,
  });
  const out = { ...headers };
  if ("cacheControl" in r && r.cacheControl) out["Cache-Control"] = r.cacheControl;
  if ("retryAfter" in r && r.retryAfter) out["Retry-After"] = String(r.retryAfter);
  return Response.json(r.body, { status: r.status, headers: out });
}
