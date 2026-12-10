import type { ImportedDevotional } from "@/lib/data/types";

/** JSON returned by GET /api/devo. Everything in ImportedDevotional can be handed to createDevotional. */
export type DevoResponse = ImportedDevotional & {
  attribution: { name: string; url: string };
  /** Set when the ESV text could not be loaded (the rest of the devotional is still usable). */
  passage_error: string | null;
};

export type ArchiveItem = { date: string; title: string; url: string; id: string };

/** JSON returned by GET /api/devo/archive. */
export type ArchiveResponse = { month: string; entries: ArchiveItem[] };
