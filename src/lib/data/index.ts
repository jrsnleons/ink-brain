import { getAuthState } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase/client";
import { LocalStore } from "./local";
import { SupabaseStore } from "./supabase";
import type { DevotionalStore, KnowledgeStore, NotesStore, PrayerStore, SearchStore } from "./types";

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

/** The active store as a PrayerStore (prayers, verse refs, On this day, Bible translation). Same instance as getStore(). */
export function getPrayerStore(): PrayerStore {
  return getStore() as NotesStore & PrayerStore;
}

/** The active store as a SearchStore (search over block text and note titles). Same instance as getStore(). */
export function getSearchStore(): SearchStore {
  return getStore() as NotesStore & SearchStore;
}

/** The active store as a DevotionalStore (imported devotionals and their application list). Same instance as getStore(). */
export function getDevotionalStore(): DevotionalStore {
  return getStore() as NotesStore & DevotionalStore;
}
