// Contract stub. The data task implements this with Supabase email sign-in.
export type AuthUser = { id: string; email: string | null };
export type AuthState = { status: "loading" | "signed-in" | "signed-out" | "local"; user: AuthUser | null };

/** True when NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are set. */
export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/** React hook. "local" means Supabase is not configured and the app runs on-device only. */
export function useAuth(): AuthState {
  return { status: isSupabaseConfigured() ? "loading" : "local", user: null };
}

export async function signInWithPassword(_email: string, _password: string): Promise<{ error: string | null }> {
  return { error: "not implemented" };
}
export async function signUpWithPassword(_email: string, _password: string): Promise<{ error: string | null }> {
  return { error: "not implemented" };
}
export async function sendMagicLink(_email: string): Promise<{ error: string | null }> {
  return { error: "not implemented" };
}
export async function signOut(): Promise<void> {}
