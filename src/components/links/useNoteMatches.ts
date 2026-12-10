"use client";

import { useEffect, useState } from "react";
import { getKnowledgeStore, type Note } from "@/lib/data";
import { normTitle, sanitizeTitle } from "@/lib/links/parse";

export type MatchItem = { kind: "note"; note: Note } | { kind: "create"; title: string };

export const matchKey = (m: MatchItem) => (m.kind === "note" ? m.note.id : "__create");

/**
 * Notes whose title contains the query (newest first), plus "Create note" when no title matches exactly.
 * `query` null means the picker is closed (nothing is fetched). `limit` is the number of notes, not counting "Create".
 */
export function useNoteMatches(query: string | null, opts: { excludeNoteId?: string; limit?: number } = {}): MatchItem[] {
  const [items, setItems] = useState<MatchItem[]>([]);
  const limit = opts.limit ?? 6;
  const exclude = opts.excludeNoteId;
  useEffect(() => {
    if (query === null) return;
    let cancelled = false;
    const t = setTimeout(() => {
      getKnowledgeStore()
        .searchNotes(query, 40)
        .then((list) => {
          if (cancelled) return;
          const notes = list.filter((n) => n.id !== exclude).slice(0, limit);
          const title = sanitizeTitle(query);
          const exact = list.some((n) => normTitle(n.title) === normTitle(title));
          const next: MatchItem[] = notes.map((note) => ({ kind: "note", note }));
          if (title && !exact) next.push({ kind: "create", title });
          setItems(next);
        })
        .catch(() => !cancelled && setItems([]));
    }, 100);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, limit, exclude]);
  return query === null ? [] : items;
}
