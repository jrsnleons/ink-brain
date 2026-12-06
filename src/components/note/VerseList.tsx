"use client";

import { useState } from "react";
import { VerseCard } from "@/components/bible/VerseCard";
import type { BibleTranslation, VerseRef } from "@/lib/data";
import type { PaperId } from "@/lib/paper";

/** Compact verse cards for a block. At most `limit` at first, with a "Show more" button. */
export function VerseList({
  refs,
  translation,
  paper,
  limit = 3,
  accent,
  fg,
}: {
  refs: VerseRef[];
  translation: BibleTranslation;
  paper?: PaperId;
  limit?: number;
  accent: string;
  fg: string;
}) {
  const [all, setAll] = useState(false);
  if (refs.length === 0) return null;
  const shown = all ? refs : refs.slice(0, limit);
  const more = refs.length - shown.length;
  return (
    <div className="flex flex-col gap-2 pb-1 pt-1" data-testid="verse-list">
      {shown.map((r) => (
        <VerseCard
          key={r.id}
          reference={{ book: r.book, chapter: r.chapter, verse_from: r.verse_from, verse_to: r.verse_to }}
          translation={translation}
          paper={paper}
          compact
        />
      ))}
      {more > 0 && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="h-11 self-start rounded-[10px] px-3 text-[13px] font-medium"
          style={{ color: accent || fg }}
        >
          Show {more} more
        </button>
      )}
    </div>
  );
}
