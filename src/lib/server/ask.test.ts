import { afterEach, describe, expect, it, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import {
  ASK_MODEL,
  FALLBACK_BETA,
  NO_NOTES_ANSWER,
  createRateLimiter,
  extractKeywords,
  handleAsk,
  mapCited,
  type AnthropicLike,
  type AskDeps,
  type SearchClient,
} from "./ask";

type Parsed = Awaited<ReturnType<AnthropicLike["beta"]["messages"]["parse"]>>;
const row = (id: string | null, over: Record<string, unknown> = {}) => ({
  kind: id ? "block" : "note",
  note_id: `note-${id ?? "t"}`,
  note_title: `Title ${id ?? "t"}`,
  block_id: id,
  snippet: `a \uE000still\uE001 snippet ${id}`,
  rank: 0.5,
  ...over,
});

function setup(opts: { parsed?: Parsed | Error; withKey?: boolean; rpc?: (args: { q: string }) => unknown[]; noSupabase?: boolean; texts?: Record<string, string> } = {}) {
  const parsed: Parsed | Error = opts.parsed ?? { parsed_output: { answer: "You wrote about stillness.", cited: ["s1"] }, stop_reason: "end_turn" };
  const parse = vi.fn(async () => {
    if (parsed instanceof Error) throw parsed;
    return parsed;
  });
  const rpc = vi.fn(async (_fn: string, args: { q: string; max_results: number }) => ({ data: (opts.rpc ?? (() => [row("b1"), row("b2")]))(args), error: null }));
  const blockTexts = vi.fn(async (ids: string[]) => ({ data: ids.map((id) => ({ id, text: opts.texts?.[id] ?? `full text of ${id}` })), error: null }));
  const search: SearchClient = { rpc, blockTexts };
  const deps: AskDeps = {
    getClient: () => (opts.withKey === false ? null : ({ beta: { messages: { parse } } } as unknown as AnthropicLike)),
    verifyUser: async (t) => (t === "good" ? { id: "u1" } : null),
    makeSearch: () => (opts.noSupabase ? null : search),
    rateLimiter: createRateLimiter(),
  };
  return { parse, rpc, blockTexts, deps };
}

const AUTH = "Bearer good";
const body = (over: Record<string, unknown> = {}) => ({ question: "What have I learned about being still?", ...over });
const params = (parse: ReturnType<typeof vi.fn>) => (parse.mock.calls[0] as unknown[])[0] as Record<string, unknown>;

afterEach(() => vi.restoreAllMocks());

describe("extractKeywords", () => {
  it("drops stop-words and keeps the rest", () => {
    expect(extractKeywords("What have I learned about being still?")).toEqual(["still"]);
    expect(extractKeywords("Where did I write about Mum's exams")).toEqual(["mum", "exams"]);
  });
  it("falls back to all words when only stop-words remain", () => {
    expect(extractKeywords("what is it")).toEqual(["what", "is", "it"]);
  });
});

describe("handleAsk validation and auth", () => {
  it("rejects missing or bad tokens with 401", async () => {
    const { deps, parse } = setup();
    expect((await handleAsk(null, body(), deps)).status).toBe(401);
    const r = await handleAsk("Bearer nope", body(), deps);
    expect(r).toMatchObject({ status: 401, body: { code: "unauthorized" } });
    expect(parse).not.toHaveBeenCalled();
  });

  it("rejects a bad question or body", async () => {
    const { deps } = setup();
    for (const b of [null, {}, body({ question: "" }), body({ question: "   " }), body({ question: "x".repeat(501) }), body({ question: 5 }), body({ sources: "no" })]) {
      expect(await handleAsk(AUTH, b, deps)).toMatchObject({ status: 400, body: { code: "bad_request" } });
    }
    expect((await handleAsk(AUTH, body({ question: "x".repeat(500) }), deps)).status).toBe(200);
  });

  it("rate limits a user after 20 calls per minute", async () => {
    const { deps } = setup();
    for (let i = 0; i < 20; i++) expect((await handleAsk(AUTH, body(), deps)).status).toBe(200);
    expect(await handleAsk(AUTH, body(), deps)).toMatchObject({ status: 429, body: { code: "rate_limited" } });
  });

  it("returns ai_unavailable without a key once there is something to answer from", async () => {
    const { deps } = setup({ withKey: false });
    expect(await handleAsk(AUTH, body(), deps)).toMatchObject({ status: 503, body: { code: "ai_unavailable" } });
  });
});

describe("retrieval", () => {
  it("searches with the keywords, then uses full block text as sources", async () => {
    const { deps, rpc, blockTexts, parse } = setup({ texts: { b1: "Be still and know. I struggle to be still." } });
    const r = await handleAsk(AUTH, body(), deps);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("search_notes", { q: "still", max_results: 12 });
    expect(blockTexts).toHaveBeenCalledWith(["b1", "b2"]);
    expect(r.status).toBe(200);
    const res = r.body as { sources: { id: string; text: string }[]; cited: string[]; model: string; answer: string };
    expect(res.sources.map((s) => s.id)).toEqual(["b1", "b2"]);
    expect(res.sources[0].text).toBe("Be still and know. I struggle to be still.");
    expect(res.cited).toEqual(["b1"]);
    expect(res.model).toBe("claude-sonnet-5-5");
    const content = ((params(parse).messages as { content: string }[])[0]).content;
    expect(content).toContain('<note id="s1"');
    expect(content).toContain("Be still and know.");
    expect(content).toContain("Question: What have I learned");
  });

  it("falls back to the three longest keywords one by one when the joined search is empty", async () => {
    const calls: string[] = [];
    const { deps, rpc } = setup({
      rpc: ({ q }) => {
        calls.push(q);
        if (q.includes(" ")) return [];
        return q === "grace" ? [row("g1", { rank: 0.9 })] : q === "mercy" ? [row("m1", { rank: 0.4 }), row("g1", { rank: 0.2 })] : [];
      },
    });
    const r = await handleAsk(AUTH, body({ question: "grace mercy faith hope" }), deps);
    expect(calls[0]).toBe("grace mercy faith hope");
    expect(new Set(calls.slice(1))).toEqual(new Set(["grace", "mercy", "faith"]));
    expect(rpc).toHaveBeenCalledTimes(4);
    expect((r.body as { sources: { id: string }[] }).sources.map((s) => s.id)).toEqual(["g1", "m1"]);
  });

  it("keeps title-only hits as sources", async () => {
    const { deps } = setup({ rpc: () => [row(null, { snippet: "\uE000Be\uE001 \uE000still\uE001 notes" })] });
    const r = await handleAsk(AUTH, body(), deps);
    const src = (r.body as { sources: { id: string; text: string; block_id: string | null }[] }).sources[0];
    expect(src).toMatchObject({ id: "note:note-t", block_id: null, text: "Note title: Be still notes" });
  });

  it("uses the client's sources (capped and clipped) when the server finds nothing", async () => {
    const { deps, parse } = setup({ rpc: () => [] });
    const sources = Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, note_id: `n${i}`, note_title: `T${i}`, block_id: `c${i}`, text: "y".repeat(3000) }));
    const r = await handleAsk(AUTH, body({ sources }), deps);
    expect(r.status).toBe(200);
    const used = (r.body as { sources: { text: string }[] }).sources;
    expect(used).toHaveLength(12);
    expect(used[0].text.length).toBe(1200);
    expect(parse).toHaveBeenCalledTimes(1);
  });

  it("works from client sources when Supabase is not configured", async () => {
    const { deps } = setup({ noSupabase: true });
    const r = await handleAsk(AUTH, body({ sources: [{ id: "c1", note_id: "n1", note_title: "T", block_id: null, text: "hello" }] }), deps);
    expect(r.status).toBe(200);
  });

  it("ignores client sources when the server search finds notes", async () => {
    const { deps } = setup();
    const r = await handleAsk(AUTH, body({ sources: [{ id: "c1", note_id: "n1", note_title: "T", block_id: null, text: "hello" }] }), deps);
    expect((r.body as { sources: { id: string }[] }).sources.map((s) => s.id)).toEqual(["b1", "b2"]);
  });

  it("survives a failing search", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps, rpc } = setup();
    rpc.mockRejectedValue(new Error("db down: secret question text"));
    const r = await handleAsk(AUTH, body(), deps);
    expect(r).toMatchObject({ status: 200, body: { answer: NO_NOTES_ANSWER, cited: [] } });
  });
});

describe("no sources", () => {
  it("answers without calling the model", async () => {
    const { deps, parse } = setup({ rpc: () => [] });
    const r = await handleAsk(AUTH, body(), deps);
    expect(r).toEqual({ status: 200, body: { answer: NO_NOTES_ANSWER, cited: [], sources: [], model: "none" } });
    expect(parse).not.toHaveBeenCalled();
  });
});

describe("model call", () => {
  it("sends the documented request shape", async () => {
    const { deps, parse } = setup();
    await handleAsk(AUTH, body(), deps);
    const p = params(parse);
    expect(p.model).toBe("claude-sonnet-5-5");
    expect(ASK_MODEL).toBe("claude-sonnet-5-5");
    expect(p.betas).toEqual([FALLBACK_BETA]);
    expect(p.fallbacks).toBe("default");
    expect((p.output_config as { effort: string }).effort).toBe("medium");
    expect(JSON.stringify((p.output_config as { format: unknown }).format)).toContain("cited");
    for (const k of ["temperature", "top_p", "top_k", "thinking", "tool_choice"]) expect(p).not.toHaveProperty(k);
    expect(String(p.system)).toContain("ONLY");
    expect(String(p.system)).toContain("150 words");
  });

  it("maps cited labels to source ids, dropping unknown and repeated ones", async () => {
    const { deps } = setup({ parsed: { parsed_output: { answer: " Yes. ", cited: ["s2", "s9", "s2", "b1", "junk"] }, stop_reason: "end_turn" } });
    const r = await handleAsk(AUTH, body(), deps);
    expect(r.body).toMatchObject({ answer: "Yes.", cited: ["b2", "b1"] });
  });

  it("maps a refusal and unusable output to 502 ai_error", async () => {
    const refusal = setup({ parsed: { parsed_output: { answer: "x", cited: [] }, stop_reason: "refusal" } });
    expect(await handleAsk(AUTH, body(), refusal.deps)).toMatchObject({ status: 502, body: { code: "ai_error" } });
    const empty = setup({ parsed: { parsed_output: null, stop_reason: "end_turn" } });
    expect(await handleAsk(AUTH, body(), empty.deps)).toMatchObject({ status: 502, body: { code: "ai_error" } });
  });

  it("maps SDK errors without leaking details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const headers = new Headers();
    const rl = setup({ parsed: new Anthropic.RateLimitError(429, { message: "secret detail" }, "secret detail", headers) });
    expect(await handleAsk(AUTH, body(), rl.deps)).toMatchObject({ status: 429, body: { code: "rate_limited" } });
    const au = setup({ parsed: new Anthropic.AuthenticationError(401, { message: "bad key sk-ant-x" }, "bad key sk-ant-x", headers) });
    const r = await handleAsk(AUTH, body(), au.deps);
    expect(r).toMatchObject({ status: 503, body: { code: "ai_unavailable" } });
    expect(JSON.stringify(r)).not.toContain("sk-ant");
    const api = setup({ parsed: new Anthropic.InternalServerError(500, { message: "boom" }, "boom", headers) });
    expect(await handleAsk(AUTH, body(), api.deps)).toMatchObject({ status: 502, body: { code: "ai_error" } });
    const odd = setup({ parsed: new Error("weird") });
    expect(await handleAsk(AUTH, body(), odd.deps)).toMatchObject({ status: 502, body: { code: "ai_error" } });
  });
});

describe("mapCited", () => {
  it("accepts labels case-insensitively and real ids", () => {
    const src = [
      { id: "a", note_id: "n", note_title: "", block_id: null, text: "" },
      { id: "b", note_id: "n", note_title: "", block_id: null, text: "" },
    ];
    expect(mapCited(["S2", "a"], src)).toEqual(["b", "a"]);
  });
});

describe("logging", () => {
  it("never logs the question or note content", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const SECRET_Q = "zebra-question-marker about being still";
    const SECRET_NOTE = "zebra-note-marker";
    const headers = new Headers();
    const scenarios = [
      setup({ texts: { b1: SECRET_NOTE } }),
      setup({ texts: { b1: SECRET_NOTE }, parsed: new Anthropic.RateLimitError(429, { message: SECRET_Q }, SECRET_Q, headers) }),
      setup({ texts: { b1: SECRET_NOTE }, parsed: new Anthropic.InternalServerError(500, { message: SECRET_NOTE }, SECRET_NOTE, headers) }),
      setup({ texts: { b1: SECRET_NOTE }, parsed: new Error(SECRET_Q) }),
      setup({ rpc: () => [] }),
    ];
    for (const s of scenarios) await handleAsk(AUTH, body({ question: SECRET_Q }), s.deps);
    const bad = setup();
    bad.rpc.mockRejectedValue(new Error(SECRET_Q));
    await handleAsk(AUTH, body({ question: SECRET_Q }), bad.deps);
    const logged = spies.flatMap((s) => s.mock.calls).map((c) => c.map(String).join(" ")).join("\n");
    expect(logged).not.toContain("zebra");
    expect(spies[3].mock.calls.length).toBeGreaterThan(0);
  });
});
