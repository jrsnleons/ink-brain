import type { NoteEdge } from "./types";

/** Fold raw (from note, to note) pairs to counted edges. Self links and pairs with a missing end are dropped. */
export function foldEdges(rows: Array<{ from: string | null; to: string | null }>): NoteEdge[] {
  const counts = new Map<string, NoteEdge>();
  for (const r of rows) {
    if (!r.from || !r.to || r.from === r.to) continue;
    const key = `${r.from}>${r.to}`;
    const hit = counts.get(key);
    if (hit) hit.count += 1;
    else counts.set(key, { from_note_id: r.from, to_note_id: r.to, count: 1 });
  }
  return [...counts.values()];
}
