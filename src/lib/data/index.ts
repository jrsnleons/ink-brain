import { getAuthState } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase/client";
import { LocalStore } from "./local";
import { SupabaseStore } from "./supabase";
import type { NotesStore } from "./types";

export * from "./types";

let local: LocalStore | null = null;
let remote: { userId: string; store: SupabaseStore } | null = null;

/** Returns the Supabase store when configured and signed in, else the local store. */
export function getStore(): NotesStore {
  const auth = getAuthState();
  const supabase = getSupabase();
  if (supabase && auth.status === "signed-in" && auth.user) {
    if (!remote || remote.userId !== auth.user.id) {
      remote = { userId: auth.user.id, store: new SupabaseStore(supabase) };
    }
    return remote.store;
  }
  local ??= new LocalStore();
  return local;
}

import type { KnowledgeStore } from "./types";

/** Contract stub: the data task makes both stores implement KnowledgeStore and returns the active one. */
export function getKnowledgeStore(): KnowledgeStore {
  throw new Error("getKnowledgeStore not implemented yet");
}
