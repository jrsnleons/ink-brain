"use client";

import { useMemo } from "react";
import type { BibleTranslation } from "@/lib/data/types";
import { verseOfTheDay } from "@/lib/bible/votd";
import { VerseCard } from "./VerseCard";

type Props = {
  translation: BibleTranslation;
  /** Optional "Journal about this verse" action. The button is hidden when omitted. */
  onJournal?: () => void;
};

/** Home-screen card: the verse of the day (same for everyone on a given day). */
export function VerseOfTheDay({ translation, onJournal }: Props) {
  const reference = useMemo(() => verseOfTheDay(new Date()), []);
  return (
    <section
      aria-label="Verse of the day"
      className="flex flex-col gap-2.5 rounded-[18px] border border-[#1F1F1F] bg-[#0A0A0A] p-[18px]"
    >
      <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-[#A78BFA]">
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" />
          <path d="M12 7v6M9 10h6" />
        </svg>
        Verse of the day
      </h2>
      <VerseCard reference={reference} translation={translation} bare />
      {onJournal ? (
        <button
          type="button"
          onClick={onJournal}
          className="mt-auto flex min-h-10 items-center justify-center rounded-[10px] border border-[#2A2A2A] text-[13px] font-medium text-[#EDEDED]"
        >
          Journal about this verse
        </button>
      ) : null}
    </section>
  );
}
