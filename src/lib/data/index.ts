// Contract stub. The data task replaces this with real implementations.
import type { NotesStore } from "./types";

export * from "./types";

/** Returns the Supabase store when configured and signed in, else the local store. */
export function getStore(): NotesStore {
  throw new Error("getStore not implemented yet");
}
