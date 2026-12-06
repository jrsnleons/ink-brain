import { get, set } from "idb-keyval";
import type { BibleTranslation, VerseRefInput } from "@/lib/data/types";
import type { Passage } from "./types";

const FRIENDLY = "Couldn't load this verse. Check your connection and try again.";

function cacheKey(ref: VerseRefInput, t: BibleTranslation): string {
  return `${t}:${ref.book}:${ref.chapter}:${ref.verse_from}-${ref.verse_to}`;
}

function isPassage(x: unknown): x is Passage {
  const p = x as Passage | null;
  return !!p && Array.isArray(p.verses) && p.verses.length > 0 && typeof p.label === "string";
}

/** Load a passage. Bible text never changes, so a cached copy (IndexedDB) is used first and works offline. */
export async function getPassage(ref: VerseRefInput, t: BibleTranslation): Promise<Passage> {
  const key = `bible:${cacheKey(ref, t)}`;
  try {
    const hit = await get<unknown>(key);
    if (isPassage(hit)) return hit;
  } catch {
    // IndexedDB unavailable: fall through to the network.
  }
  const base = process.env.NEXT_PUBLIC_API_BASE ?? "";
  const q = new URLSearchParams({
    t,
    b: String(ref.book),
    c: String(ref.chapter),
    v1: String(ref.verse_from),
    v2: String(ref.verse_to),
  });
  let data: unknown;
  try {
    const res = await fetch(`${base}/api/bible/passage?${q.toString()}`);
    if (!res.ok) throw new Error(String(res.status));
    data = await res.json();
  } catch {
    throw new Error(FRIENDLY);
  }
  if (!isPassage(data)) throw new Error(FRIENDLY);
  try {
    await set(key, data);
  } catch {
    // Cache is best effort.
  }
  return data;
}
