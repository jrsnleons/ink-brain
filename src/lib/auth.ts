import { useSyncExternalStore } from "react";
import { getSupabase } from "@/lib/supabase/client";

export type AuthUser = { id: string; email: string | null };
export type AuthState = { status: "loading" | "signed-in" | "signed-out" | "local"; user: AuthUser | null };

/** True when NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are set. */
export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

// ---------------------------------------------------------------------------
// Tiny module-level store fed by supabase.auth.onAuthStateChange.
// ---------------------------------------------------------------------------
const LOCAL_STATE: AuthState = { status: "local", user: null };
const LOADING_STATE: AuthState = { status: "loading", user: null };

let state: AuthState = isSupabaseConfigured() ? LOADING_STATE : LOCAL_STATE;
let started = false;
const listeners = new Set<() => void>();

function setState(next: AuthState) {
  if (next.status === state.status && next.user?.id === state.user?.id && next.user?.email === state.user?.email) return;
  state = next;
  listeners.forEach((l) => l());
}

function start() {
  if (started) return;
  const supabase = getSupabase();
  if (!supabase) return;
  started = true;
  supabase.auth.onAuthStateChange((_event, session) => {
    setState(
      session?.user
        ? { status: "signed-in", user: { id: session.user.id, email: session.user.email ?? null } }
        : { status: "signed-out", user: null },
    );
  });
  // onAuthStateChange fires INITIAL_SESSION on subscribe; this is a fallback.
  void supabase.auth.getSession().then(({ data }) => {
    if (state.status === "loading") {
      setState(
        data.session?.user
          ? { status: "signed-in", user: { id: data.session.user.id, email: data.session.user.email ?? null } }
          : { status: "signed-out", user: null },
      );
    }
  });
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Current auth state outside React (used by getStore()). */
export function getAuthState(): AuthState {
  start();
  return state;
}

/** Subscribe to auth changes outside React. Returns an unsubscribe function. */
export function subscribeAuth(listener: () => void): () => void {
  return subscribe(listener);
}

/** React hook. "local" means Supabase is not configured and the app runs on-device only. */
export function useAuth(): AuthState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => (isSupabaseConfigured() ? LOADING_STATE : LOCAL_STATE),
  );
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------
type Result = { error: string | null };

/** Map Supabase auth errors to short, human messages. */
export function humanizeAuthError(err: { message?: string; code?: string; status?: number } | null | undefined): string {
  if (!err) return "Something went wrong. Try again.";
  const code = err.code ?? "";
  const msg = (err.message ?? "").toLowerCase();
  if (code === "invalid_credentials" || msg.includes("invalid login credentials")) return "That password isn't right.";
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || err.status === 429 || msg.includes("rate limit"))
    return "Too many attempts. Wait a minute and try again.";
  if (msg.includes("failed to fetch") || msg.includes("network") || err.status === 0) return "Can't reach the server. Check your connection.";
  return "Could not sign in. Try again.";
}

function notConfigured(): Result {
  return { error: "Sign-in is not set up. The app is running on this device only." };
}

async function signInWithPassword(email: string, password: string): Promise<Result> {
  const supabase = getSupabase();
  if (!supabase) return notConfigured();
  try {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    return { error: error ? humanizeAuthError(error) : null };
  } catch (e) {
    return { error: humanizeAuthError(e as Error) };
  }
}

/** The single account's email in Supabase. Not a secret; it never receives mail. */
export const OWNER_EMAIL = process.env.NEXT_PUBLIC_OWNER_EMAIL || "me@inkbrain.app";

/** Sign in as the one owner account with just a password. */
export function signInWithOwnerPassword(password: string): Promise<Result> {
  return signInWithPassword(OWNER_EMAIL, password);
}

export async function signOut(): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  try {
    await supabase.auth.signOut();
  } catch {
    // Ignore: the local session is cleared by onAuthStateChange regardless.
  }
}
