// POST /api/ask: a question in, an answer from the user's own notes out.
// Server only. Excluded from the Capacitor export build (see next.config.ts).
// Retrieval runs as the user (their JWT + the anon key, never a service key), so RLS applies.
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { createRateLimiter, handleAsk, type AnthropicLike, type SearchClient } from "@/lib/server/ask";

export const runtime = "nodejs";
export const maxDuration = 60;

// Capacitor Android WebView origins (plus same-origin, which needs no CORS headers).
const ALLOWED_ORIGINS = new Set(["https://localhost", "capacitor://localhost", "http://localhost"]);

function corsHeaders(origin: string | null): Record<string, string> {
  const h: Record<string, string> = { Vary: "Origin" };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
    h["Access-Control-Max-Age"] = "86400";
  }
  return h;
}

const rateLimiter = createRateLimiter();
let anthropic: Anthropic | null = null;

function getClient(): AnthropicLike | null {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  anthropic ??= new Anthropic({ apiKey });
  return anthropic as unknown as AnthropicLike;
}

async function verifyUser(token: string): Promise<{ id: string } | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return null;
  const supabase = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return { id: data.user.id };
}

function makeSearch(token: string): SearchClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return null;
  const db = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  return {
    rpc: (fn, args) => db.rpc(fn, args),
    blockTexts: (ids) => db.from("blocks").select("id,text").in("id", ids),
  };
}

export function OPTIONS(request: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(request.headers.get("origin")) });
}

export async function POST(request: Request): Promise<Response> {
  const headers = corsHeaders(request.headers.get("origin"));
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const result = await handleAsk(request.headers.get("authorization"), body, { getClient, verifyUser, makeSearch, rateLimiter });
  return Response.json(result.body, { status: result.status, headers });
}
