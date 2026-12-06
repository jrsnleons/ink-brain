// GET /api/devo/archive?month=YYYY-MM (default: this month): day, title and id of each devotional.
import { corsHeaders, realDeps, serve } from "@/lib/devo/http";
import { handleArchive } from "@/lib/devo/server";

export const runtime = "nodejs";
export const maxDuration = 30;

export function OPTIONS(request: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(request.headers.get("origin")) });
}

export async function GET(request: Request): Promise<Response> {
  return serve(request, (params) => handleArchive(params, realDeps()));
}
