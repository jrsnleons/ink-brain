// Apply the edits that were stashed (see draftJournal) when the page went away before a debounced save finished.
import { getDevotionalStore, getKnowledgeStore, getStore } from "./index";
import { replayDrafts } from "./draftJournal";
import type { ApplicationItem } from "./types";
import { dropBlankActions } from "@/lib/devo/writing";
import { createTitleCommitter, syncBlockLinks, type LinkStore } from "@/lib/links/service";

/** Call once the right store is known (after auth). Safe to call from several editors at once. */
export function replayStashedDrafts(): Promise<number> {
  return replayDrafts({
    async title(noteId, title) {
      const store = getStore();
      const note = await store.getNote(noteId);
      if (!note) return;
      if (note.title !== title) await store.updateNote(noteId, { title });
      // leaving the page counts as committing the rename
      await createTitleCommitter(store as unknown as LinkStore & Parameters<typeof createTitleCommitter>[0], noteId, note.title).commit(title);
    },
    async block(blockId, text) {
      const store = getKnowledgeStore();
      const [block] = await store.getBlocks([blockId]);
      if (!block) return;
      if (block.text !== text) {
        await store.updateBlock(blockId, { text });
        await syncBlockLinks(store as LinkStore, block, block.text, text).catch(() => false);
      }
    },
    async app(devotionalId, items) {
      await getDevotionalStore().updateApplication(devotionalId, dropBlankActions(items as ApplicationItem[]));
    },
  });
}
