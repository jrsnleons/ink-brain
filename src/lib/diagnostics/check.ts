// Connection check for Settings: is Supabase reachable, is the person signed in, does the API server answer.
// Pure-ish: the network, the session lookup and the clock are injected, so it is unit tested without a browser.

export type CheckId = "supabase" | "session" | "api";

export interface CheckResult {
  id: CheckId;
  label: string;
  /** true passed, false failed, null skipped (nothing to check). */
  ok: boolean | null;
  /** Milliseconds the request took (null when nothing was sent). */
  ms: number | null;
  /** Plain-language result. */
  message: string;
}

export interface CheckEnv {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  apiBase?: string;
  /** location.origin */
  origin: string;
  /** navigator.onLine */
  online: boolean;
}

export interface CheckDeps {
  fetch: typeof fetch;
  /** Milliseconds, monotonic (performance.now). */
  now(): number;
  /** The signed-in session, or null when signed out. Throw to report an error. */
  getSession(): Promise<{ signedIn: boolean } | null>;
  /** Give up after this long (default 8000). */
  timeoutMs?: number;
}

export interface ValuesInUse {
  supabaseHost: string;
  apiHost: string;
  origin: string;
  online: boolean;
}

export interface CheckReport {
  values: ValuesInUse;
  results: CheckResult[];
}

/** Just the host of a URL, for showing; "not set" when empty or not a URL. */
export function hostOf(url: string | undefined | null): string {
  if (!url) return "not set";
  try {
    return new URL(url).host;
  } catch {
    return "not a valid address";
  }
}

/** Turn a thrown network error into something a person can act on. */
export function friendlyNetworkError(what: string, err: unknown, timeoutMs = 8000): string {
  const name = err instanceof Error ? err.name : "";
  const raw = err instanceof Error ? err.message : String(err);
  if (name === "AbortError" || name === "TimeoutError" || /abort|timed? ?out/i.test(raw)) {
    return `${what} did not answer within ${Math.round(timeoutMs / 1000)} seconds. The connection may be very slow, or something is blocking it.`;
  }
  if (/failed to fetch|load failed|networkerror|network request failed|fetch failed/i.test(raw)) {
    return `The app couldn't reach ${what}. Is the tablet online? Is a VPN/firewall blocking it? (${raw})`;
  }
  return `${what} gave an error: ${raw}`;
}

async function timed<T>(deps: CheckDeps, run: (signal: AbortSignal) => Promise<T>): Promise<{ value: T; ms: number }> {
  const ctl = new AbortController();
  const limit = deps.timeoutMs ?? 8000;
  const timer = setTimeout(() => ctl.abort(), limit);
  const t0 = deps.now();
  try {
    const value = await run(ctl.signal);
    return { value, ms: Math.round(deps.now() - t0) };
  } catch (err) {
    const ms = Math.round(deps.now() - t0);
    throw Object.assign(err instanceof Error ? err : new Error(String(err)), { ms });
  } finally {
    clearTimeout(timer);
  }
}

const msOf = (err: unknown): number | null => (err && typeof err === "object" && "ms" in err ? ((err as { ms: number }).ms ?? null) : null);

async function checkSupabase(env: CheckEnv, deps: CheckDeps): Promise<CheckResult> {
  const label = "Supabase (your notes account)";
  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    return {
      id: "supabase",
      label,
      ok: null,
      ms: null,
      message: "Not set up in this build, so the app runs on this device only. Nothing to check.",
    };
  }
  const url = `${env.supabaseUrl.replace(/\/+$/, "")}/auth/v1/health`;
  try {
    const { value: res, ms } = await timed(deps, (signal) =>
      deps.fetch(url, { headers: { apikey: env.supabaseAnonKey! }, cache: "no-store", signal }),
    );
    if (res.ok) return { id: "supabase", label, ok: true, ms, message: `Reachable (${hostOf(env.supabaseUrl)}), answered in ${ms} ms.` };
    const hint =
      res.status === 401 || res.status === 403
        ? "The server answered but refused the key. Check that the app was built with the right Supabase anon key."
        : res.status === 404
          ? "The server answered but this address is not a Supabase project. Check the Supabase URL."
          : "The server answered with an error. It may be paused or having a problem.";
    return { id: "supabase", label, ok: false, ms, message: `${hint} (HTTP ${res.status})` };
  } catch (err) {
    return { id: "supabase", label, ok: false, ms: msOf(err), message: friendlyNetworkError(`Supabase (${hostOf(env.supabaseUrl)})`, err, deps.timeoutMs) };
  }
}

async function checkSession(env: CheckEnv, deps: CheckDeps): Promise<CheckResult> {
  const label = "Signed in";
  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    return { id: "session", label, ok: null, ms: null, message: "No account in this build (local mode)." };
  }
  const t0 = deps.now();
  try {
    const s = await deps.getSession();
    const ms = Math.round(deps.now() - t0);
    if (s?.signedIn) return { id: "session", label, ok: true, ms, message: "You are signed in." };
    return { id: "session", label, ok: false, ms, message: "You are not signed in. Sign in from Settings → Account so your notes sync." };
  } catch (err) {
    const ms = Math.round(deps.now() - t0);
    return { id: "session", label, ok: false, ms, message: `Could not read your sign-in: ${err instanceof Error ? err.message : String(err)}` };
  }
}

async function checkApi(env: CheckEnv, deps: CheckDeps): Promise<CheckResult> {
  const label = "API server (handwriting AI, Bible)";
  const base = (env.apiBase ?? "").replace(/\/+$/, "");
  const url = `${base}/api/bible/health`;
  const where = base ? hostOf(base) : `this app's own address (${hostOf(env.origin)})`;
  try {
    // A plain GET with no custom headers: no CORS preflight.
    const { value: res, ms } = await timed(deps, (signal) => deps.fetch(url, { cache: "no-store", signal }));
    if (res.ok) return { id: "api", label, ok: true, ms, message: `Reachable (${where}), answered in ${ms} ms.` };
    if (res.status === 404 && !base) {
      return {
        id: "api",
        label,
        ok: false,
        ms,
        message: "This app has no server of its own, and no API address was set when it was built (NEXT_PUBLIC_API_BASE). Handwriting AI and Bible lookups need it. (HTTP 404)",
      };
    }
    if (res.status === 502 || res.status === 503) {
      return { id: "api", label, ok: false, ms, message: `The API server is up but its Bible source (bolls.life) did not answer. Try again in a minute. (HTTP ${res.status})` };
    }
    return { id: "api", label, ok: false, ms, message: `The API server answered with an error. (HTTP ${res.status})` };
  } catch (err) {
    const blocked = base && /failed to fetch|load failed|networkerror/i.test(err instanceof Error ? err.message : "")
      ? " If other sites work, the server may not allow this app's address (CORS)."
      : "";
    return { id: "api", label, ok: false, ms: msOf(err), message: friendlyNetworkError(`the API server (${where})`, err, deps.timeoutMs) + blocked };
  }
}

/** Run all three checks (in parallel) and report what values the app is using. */
export async function runConnectionCheck(env: CheckEnv, deps: CheckDeps): Promise<CheckReport> {
  const [supabase, session, api] = await Promise.all([checkSupabase(env, deps), checkSession(env, deps), checkApi(env, deps)]);
  return {
    values: {
      supabaseHost: hostOf(env.supabaseUrl),
      apiHost: env.apiBase ? hostOf(env.apiBase) : "not set (same address as the app)",
      origin: env.origin,
      online: env.online,
    },
    results: [supabase, session, api],
  };
}
