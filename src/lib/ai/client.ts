// Client side of the handwriting reader: POSTs to the server route with the Supabase access token.
import { getSupabase } from "@/lib/supabase/client";
import type { AskRequest, AskResponse, ReadPageError, ReadPageRequest, ReadPageResponse } from "./types";

export class AiError extends Error {
  code: ReadPageError["code"] | "network";
  constructor(code: AiError["code"], message: string) {
    super(message);
    this.name = "AiError";
    this.code = code;
  }
}

const FRIENDLY: Record<string, string> = {
  unauthorized: "Sign in to use handwriting reading",
  bad_request: "This page could not be sent for reading",
  rate_limited: "Too many requests. Wait a minute and try again",
  ai_unavailable: "Handwriting reading is not available right now",
  ai_error: "Reading failed. Try again",
  network: "Could not reach the server. Check your connection",
};

const ASK_FRIENDLY: Record<string, string> = {
  ...FRIENDLY,
  unauthorized: "Unlock Inkbrain to ask your notes",
  bad_request: "That question could not be sent",
  ai_unavailable: "Asking your notes is not available right now",
  ai_error: "Could not get an answer. Try again",
};

export async function readPage(req: ReadPageRequest): Promise<ReadPageResponse> {
  const auth = getSupabase()?.auth;
  const { data } = (await auth?.getSession()) ?? { data: { session: null } };
  const token = data.session?.access_token;
  // A device-only install has no sign-in to offer.
  if (!token) throw new AiError("unauthorized", auth ? FRIENDLY.unauthorized : "Handwriting reading needs sync to be set up");

  const base = process.env.NEXT_PUBLIC_API_BASE ?? "";
  let res: Response;
  try {
    res = await fetch(`${base}/api/read-page`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(req),
    });
  } catch {
    throw new AiError("network", FRIENDLY.network);
  }

  if (!res.ok) {
    let code: string = res.status === 401 ? "unauthorized" : res.status === 429 ? "rate_limited" : "ai_error";
    try {
      const j = (await res.json()) as Partial<ReadPageError>;
      if (j.code && j.code in FRIENDLY) code = j.code;
    } catch {
      // non-JSON error body (e.g. platform 413/504): keep the status-derived code
    }
    throw new AiError(code as AiError["code"], FRIENDLY[code] ?? FRIENDLY.ai_error);
  }
  try {
    return (await res.json()) as ReadPageResponse;
  } catch {
    throw new AiError("ai_error", FRIENDLY.ai_error);
  }
}

/** Ask a question about the user's notes. Needs sign-in; the server searches the notes (or uses req.sources). */
export async function askNotes(req: AskRequest): Promise<AskResponse> {
  const auth = getSupabase()?.auth;
  const { data } = (await auth?.getSession()) ?? { data: { session: null } };
  const token = data.session?.access_token;
  if (!token) throw new AiError("unauthorized", auth ? ASK_FRIENDLY.unauthorized : "Asking your notes needs sync to be set up");

  const base = process.env.NEXT_PUBLIC_API_BASE ?? "";
  let res: Response;
  try {
    res = await fetch(`${base}/api/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(req),
    });
  } catch {
    throw new AiError("network", ASK_FRIENDLY.network);
  }

  if (!res.ok) {
    let code: string = res.status === 401 ? "unauthorized" : res.status === 429 ? "rate_limited" : "ai_error";
    try {
      const j = (await res.json()) as Partial<ReadPageError>;
      if (j.code && j.code in ASK_FRIENDLY) code = j.code;
    } catch {
      // non-JSON error body: keep the status-derived code
    }
    throw new AiError(code as AiError["code"], ASK_FRIENDLY[code] ?? ASK_FRIENDLY.ai_error);
  }
  try {
    return (await res.json()) as AskResponse;
  } catch {
    throw new AiError("ai_error", ASK_FRIENDLY.ai_error);
  }
}
