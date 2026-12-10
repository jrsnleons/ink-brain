import { describe, expect, it } from "vitest";
import { friendlyNetworkError, hostOf, runConnectionCheck, type CheckDeps, type CheckEnv } from "./check";

const env: CheckEnv = {
  supabaseUrl: "https://abc.supabase.co",
  supabaseAnonKey: "anon-key",
  apiBase: "https://api.example.com",
  origin: "https://localhost",
  online: true,
};

function deps(over: Partial<CheckDeps> & { fetchImpl?: (url: string, init?: RequestInit) => Promise<Response> }): CheckDeps & { calls: Array<{ url: string; init?: RequestInit }> } {
  let t = 0;
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const impl = over.fetchImpl ?? (async () => new Response("{}", { status: 200 }));
  return {
    calls,
    fetch: (async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      t += 25;
      return impl(String(url), init);
    }) as typeof fetch,
    now: () => t,
    getSession: over.getSession ?? (async () => ({ signedIn: true })),
    timeoutMs: over.timeoutMs,
  };
}

const failFetch = async () => {
  throw new TypeError("Failed to fetch");
};

describe("hostOf", () => {
  it("shows only the host", () => {
    expect(hostOf("https://abc.supabase.co/rest/v1")).toBe("abc.supabase.co");
    expect(hostOf("")).toBe("not set");
    expect(hostOf(undefined)).toBe("not set");
    expect(hostOf("nonsense")).toBe("not a valid address");
  });
});

describe("friendlyNetworkError", () => {
  it("explains Failed to fetch in plain words", () => {
    const m = friendlyNetworkError("Supabase (abc.supabase.co)", new TypeError("Failed to fetch"));
    expect(m).toContain("couldn't reach Supabase (abc.supabase.co)");
    expect(m).toContain("Is the tablet online?");
    expect(m).toContain("VPN/firewall");
    expect(m).toContain("Failed to fetch");
  });
  it("explains timeouts and passes other errors through", () => {
    expect(friendlyNetworkError("X", Object.assign(new Error("aborted"), { name: "AbortError" }), 5000)).toContain("5 seconds");
    expect(friendlyNetworkError("X", new Error("weird"))).toBe("X gave an error: weird");
  });
});

describe("runConnectionCheck", () => {
  it("passes everything when all is reachable and reports timings and values", async () => {
    const d = deps({});
    const r = await runConnectionCheck(env, d);
    expect(r.results.map((x) => [x.id, x.ok])).toEqual([["supabase", true], ["session", true], ["api", true]]);
    expect(r.results[0].ms).toBeGreaterThanOrEqual(25);
    expect(r.results[0].message).toContain("abc.supabase.co");
    expect(r.values).toEqual({ supabaseHost: "abc.supabase.co", apiHost: "api.example.com", origin: "https://localhost", online: true });
  });
  it("calls the right addresses, with the apikey header, and no custom headers on the API (no preflight)", async () => {
    const d = deps({});
    await runConnectionCheck({ ...env, supabaseUrl: "https://abc.supabase.co/", apiBase: "https://api.example.com/" }, d);
    const s = d.calls.find((c) => c.url.includes("supabase"))!;
    expect(s.url).toBe("https://abc.supabase.co/auth/v1/health");
    expect((s.init?.headers as Record<string, string>).apikey).toBe("anon-key");
    const a = d.calls.find((c) => c.url.includes("/api/"))!;
    expect(a.url).toBe("https://api.example.com/api/bible/health");
    expect(a.init?.headers).toBeUndefined();
    expect(a.init?.method ?? "GET").toBe("GET");
  });
  it("fails Supabase with the friendly message when the network is blocked", async () => {
    const r = await runConnectionCheck(env, deps({ fetchImpl: failFetch }));
    const s = r.results.find((x) => x.id === "supabase")!;
    expect(s.ok).toBe(false);
    expect(s.message).toContain("couldn't reach Supabase (abc.supabase.co)");
    expect(s.message).toContain("VPN/firewall");
    expect(s.ms).toBeGreaterThanOrEqual(25);
    expect(r.results.find((x) => x.id === "api")!.ok).toBe(false);
  });
  it("explains a refused key and a wrong address", async () => {
    const r401 = await runConnectionCheck(env, deps({ fetchImpl: async () => new Response("", { status: 401 }) }));
    expect(r401.results[0].message).toContain("refused the key");
    const r404 = await runConnectionCheck(env, deps({ fetchImpl: async () => new Response("", { status: 404 }) }));
    expect(r404.results[0].message).toContain("not a Supabase project");
  });
  it("reports signed out and a failing session lookup", async () => {
    const out = await runConnectionCheck(env, deps({ getSession: async () => ({ signedIn: false }) }));
    expect(out.results[1]).toMatchObject({ id: "session", ok: false });
    expect(out.results[1].message).toContain("not signed in");
    const err = await runConnectionCheck(env, deps({ getSession: async () => { throw new Error("storage blocked"); } }));
    expect(err.results[1].ok).toBe(false);
    expect(err.results[1].message).toContain("storage blocked");
  });
  it("skips Supabase and the session in local mode", async () => {
    const d = deps({});
    const r = await runConnectionCheck({ ...env, supabaseUrl: undefined, supabaseAnonKey: undefined }, d);
    expect(r.results.map((x) => x.ok)).toEqual([null, null, true]);
    expect(r.values.supabaseHost).toBe("not set");
    expect(d.calls.some((c) => c.url.includes("supabase"))).toBe(false);
  });
  it("explains a missing API base when the app's own address has no API", async () => {
    const r = await runConnectionCheck({ ...env, apiBase: "" }, deps({ fetchImpl: async (u) => (u.includes("/api/") ? new Response("", { status: 404 }) : new Response("{}")) }));
    const api = r.results[2];
    expect(api.ok).toBe(false);
    expect(api.message).toContain("NEXT_PUBLIC_API_BASE");
    expect(r.values.apiHost).toContain("not set");
  });
  it("explains an upstream failure and a timeout", async () => {
    const r = await runConnectionCheck(env, deps({ fetchImpl: async (u) => (u.includes("/api/") ? new Response("", { status: 502 }) : new Response("{}")) }));
    expect(r.results[2].message).toContain("bolls.life");
    const slow = await runConnectionCheck(
      env,
      deps({
        timeoutMs: 20,
        fetchImpl: (_u, init) =>
          new Promise((_res, rej) => {
            init?.signal?.addEventListener("abort", () => rej(Object.assign(new Error("The operation was aborted"), { name: "AbortError" })));
          }),
      }),
    );
    expect(slow.results[0].ok).toBe(false);
    expect(slow.results[0].message).toContain("did not answer");
  });
});
