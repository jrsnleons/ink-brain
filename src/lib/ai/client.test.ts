import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
vi.mock("@/lib/supabase/client", () => ({ getSupabase: () => ({ auth: { getSession } }) }));

import { AiError, askNotes } from "./client";

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  getSession.mockResolvedValue({ data: { session: { access_token: "tok" } } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  getSession.mockReset();
});

describe("askNotes", () => {
  it("posts the question with the bearer token and returns the response", async () => {
    const res = { answer: "A", cited: ["x"], sources: [], model: "m" };
    fetchMock.mockResolvedValue(new Response(JSON.stringify(res), { status: 200 }));
    expect(await askNotes({ question: "q" })).toEqual(res);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/ask");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(init.body as string)).toEqual({ question: "q" });
  });

  it("is unauthorized without a session, without calling the network", async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    await expect(askNotes({ question: "q" })).rejects.toMatchObject({ code: "unauthorized", message: "Unlock Inkbrain to ask your notes" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps server error codes and network failures", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: "x", code: "rate_limited" }), { status: 429 }));
    await expect(askNotes({ question: "q" })).rejects.toMatchObject({ code: "rate_limited" });
    fetchMock.mockResolvedValue(new Response("gateway", { status: 504 }));
    await expect(askNotes({ question: "q" })).rejects.toMatchObject({ code: "ai_error" });
    fetchMock.mockRejectedValue(new TypeError("offline"));
    const e = await askNotes({ question: "q" }).catch((x) => x);
    expect(e).toBeInstanceOf(AiError);
    expect(e.code).toBe("network");
  });
});
