// Request plumbing shared by the two devo routes: CORS, light per-IP rate limit, JSON reply.
import { createRateLimiter, type RateLimiter } from "@/lib/server/readPage";
import { createDevoCaches, type DevoDeps, type DevoFetch, type DevoResult } from "./server";

// Capacitor Android WebView origins (plus same-origin, which needs no CORS headers).
const ALLOWED_ORIGINS = new Set(["https://localhost", "capacitor://localhost", "http://localhost"]);

export function corsHeaders(origin: string | null): Record<string, string> {
  const h: Record<string, string> = { Vary: "Origin" };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Allow-Methods"] = "GET, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Access-Control-Max-Age"] = "86400";
  }
  return h;
}

/** 60 requests per minute per IP, per server instance. */
export const devoRateLimiter: RateLimiter = createRateLimiter(60, 60_000);
export const devoCaches = createDevoCaches();

export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  return fwd?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

export function realDeps(): DevoDeps {
  return { fetch: fetch as unknown as DevoFetch, now: () => new Date(), caches: devoCaches };
}

export async function serve(
  request: Request,
  run: (params: URLSearchParams) => Promise<DevoResult>,
  limiter: RateLimiter = devoRateLimiter,
): Promise<Response> {
  const headers = corsHeaders(request.headers.get("origin"));
  if (!limiter.allow(clientIp(request))) {
    return Response.json({ error: "Too many requests. Please slow down." }, { status: 429, headers: { ...headers, "Retry-After": "60" } });
  }
  const result = await run(new URL(request.url).searchParams);
  const out = { ...headers };
  if (result.cacheControl) out["Cache-Control"] = result.cacheControl;
  return Response.json(result.body, { status: result.status, headers: out });
}
