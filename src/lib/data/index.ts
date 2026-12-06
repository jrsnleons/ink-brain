import { getAuthState } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase/client";
import { LocalStore } from "./local";
import { SupabaseStore } from "./supabase";
import type { KnowledgeStore, NotesStore } from "./types";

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

/** The active store as a KnowledgeStore (blocks, tags, links, settings). Same instance as getStore(). */
export function getKnowledgeStore(): KnowledgeStore {
  return getStore() as NotesStore & KnowledgeStore;
}

import type { PrayerStore } from "./types";

/** Contract stub: the phase 3 data task implements PrayerStore on both stores and returns the active one. */
export function getPrayerStore(): PrayerStore {
  throw new Error("getPrayerStore not implemented yet");
}
