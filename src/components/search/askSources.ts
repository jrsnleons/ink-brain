// Local mode has no server search, so the client finds the excerpts itself and sends them with the question.
import type { AskSource } from "@/lib/ai/types";
import { extractKeywords } from "@/lib/data/searchUtil";
import type { Block, SearchHit, SearchStore } from "@/lib/data/types";

const MAX = 12;

/** Same strategy as the server: all keywords together, else the three longest one by one. */
export async function collectLocalSources(
  question: string,
  search: SearchStore,
  listBlocks: (noteId: string) => Promise<Block[]>,
): Promise<AskSource[]> {
  const keywords = extractKeywords(question);
  if (keywords.length === 0) return [];
  let hits: SearchHit[] = await search.search(keywords.join(" "), { limit: MAX });
  if (hits.length === 0 && keywords.length > 1) {
    const longest = [...keywords].sort((a, b) => b.length - a.length).slice(0, 3);
    const lists = await Promise.all(longest.map((w) => search.search(w, { limit: MAX })));
    const best = new Map<string, SearchHit>();
    for (const h of lists.flat()) {
      const key = h.block_id ?? `note:${h.note_id}`;
      if (!best.has(key) || best.get(key)!.rank < h.rank) best.set(key, h);
    }
    hits = [...best.values()].sort((a, b) => b.rank - a.rank).slice(0, MAX);
  }

  const noteIds = [...new Set(hits.filter((h) => h.block_id).map((h) => h.note_id))];
  const blocksByNote = new Map<string, Map<string, string>>();
  await Promise.all(
    noteIds.map(async (id) => {
      const blocks = await listBlocks(id).catch((): Block[] => []);
      blocksByNote.set(id, new Map(blocks.map((b) => [b.id, b.text])));
    }),
  );

  const out: AskSource[] = [];
  const seen = new Set<string>();
  for (const h of hits) {
    const id = h.block_id ?? `note:${h.note_id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const stripped = h.snippet.replace(/\[\[|\]\]/g, "");
    const text = h.block_id ? (blocksByNote.get(h.note_id)?.get(h.block_id) ?? stripped) : `Note title: ${stripped}`;
    if (!text.trim()) continue;
    out.push({ id, note_id: h.note_id, note_title: h.note_title, block_id: h.block_id, text: text.slice(0, 1200) });
    if (out.length === MAX) break;
  }
  return out;
}
