// GET /api/devo?id=<source id> | ?date=YYYY-MM-DD | (nothing = today). Public content, light rate limit.
// Server only (see next.config.ts). Source: devo.livingwordnra.com; Bible text: bolls.life (ESV).
import { corsHeaders, realDeps, serve } from "@/lib/devo/http";
import { handleDevo } from "@/lib/devo/server";

export const runtime = "nodejs";
export const maxDuration = 30;

export function OPTIONS(request: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(request.headers.get("origin")) });
}

export async function GET(request: Request): Promise<Response> {
  return serve(request, (params) => handleDevo(params, realDeps()));
}
