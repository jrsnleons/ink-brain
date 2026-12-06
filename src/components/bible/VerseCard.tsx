"use client";

import { useCallback, useEffect, useState } from "react";
import type { BibleTranslation, VerseRefInput } from "@/lib/data/types";
import { getPassage } from "@/lib/bible/client";
import { formatRef } from "@/lib/bible/parse";
import type { Passage } from "@/lib/bible/types";
import { PAPERS, type PaperId } from "@/lib/paper";

type Props = {
  reference: VerseRefInput;
  translation: BibleTranslation;
  /** When given, the card is drawn on that note paper; otherwise on the AMOLED chrome. */
  paper?: PaperId;
  compact?: boolean;
  /** Drop the card's own background, border and padding (when it sits inside another card). */
  bare?: boolean;
  onRemove?: () => void;
};

type State = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; passage: Passage };

export function VerseCard({ reference, translation, paper, compact = false, bare = false, onRemove }: Props) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const { book, chapter, verse_from, verse_to } = reference;

  useEffect(() => {
    let cancelled = false;
    getPassage({ book, chapter, verse_from, verse_to }, translation).then(
      (passage) => !cancelled && setState({ status: "ready", passage }),
      (e: unknown) =>
        !cancelled && setState({ status: "error", message: e instanceof Error ? e.message : "Couldn't load this verse." }),
    );
    return () => {
      cancelled = true;
    };
  }, [book, chapter, verse_from, verse_to, translation, attempt]);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  const p = paper ? PAPERS[paper] : null;
  const c = p
    ? { bg: p.page, border: p.rule, text: p.ink, muted: p.ink + "AA", accent: p.accent, chip: p.accent + "26" }
    : { bg: "#0A0A0A", border: "#1F1F1F", text: "#EDEDED", muted: "#9A9A9A", accent: "#A78BFA", chip: "#A78BFA26" };

  const label = state.status === "ready" ? state.passage.label : formatRef(reference);
  const multi = state.status === "ready" && state.passage.verses.length > 1;
  const pad = bare ? "" : compact ? "border p-3" : "border p-4";

  return (
    <article
      aria-busy={state.status === "loading"}
      aria-label={`Bible verse ${label}`}
      className={`flex flex-col gap-2 rounded-[14px] ${pad}`}
      style={bare ? { color: c.text } : { background: c.bg, borderColor: c.border, color: c.text }}
    >
      <header className="flex items-center gap-2">
        <span className="font-serif font-semibold" style={{ fontSize: compact ? 14 : 15 }}>
          {label}
        </span>
        <span
          className="rounded-full px-2 text-[11px] font-semibold leading-5"
          style={{ background: c.chip, color: c.accent }}
        >
          {translation}
        </span>
        {onRemove ? (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${label}`}
            className="ml-auto flex h-8 w-8 items-center justify-center rounded-full text-lg leading-none"
            style={{ color: c.muted }}
          >
            ×
          </button>
        ) : null}
      </header>

      {state.status === "loading" ? (
        <div className="flex flex-col gap-2" role="status" aria-label="Loading verse">
          <span className="m-skeleton h-3.5 w-full rounded" style={{ backgroundColor: c.border }} />
          <span className="m-skeleton h-3.5 w-11/12 rounded" style={{ backgroundColor: c.border }} />
          <span className="m-skeleton h-3.5 w-2/3 rounded" style={{ backgroundColor: c.border }} />
        </div>
      ) : null}

      {state.status === "error" ? (
        <div className="flex flex-col items-start gap-2" role="alert">
          <span className="text-[13px]" style={{ color: c.muted }}>
            {state.message}
          </span>
          <button
            type="button"
            onClick={retry}
            className="min-h-9 rounded-[10px] border px-3 text-[13px] font-medium"
            style={{ borderColor: c.accent, color: c.accent }}
          >
            Retry
          </button>
        </div>
      ) : null}

      {state.status === "ready" ? (
        <p className="m-fade-in font-serif" style={{ fontSize: compact ? 15 : 17, lineHeight: compact ? "22px" : "26px" }}>
          {state.passage.verses.map((v, i) => (
            <span key={v.verse}>
              {i > 0 ? " " : ""}
              {multi ? (
                <sup className="mr-0.5 font-sans text-[10px] font-semibold" style={{ color: c.accent }}>
                  {v.verse}
                </sup>
              ) : null}
              {v.text}
            </span>
          ))}
        </p>
      ) : null}

      <footer className="text-[11px]" style={{ color: c.muted }}>
        Text: bolls.life
      </footer>
    </article>
  );
}
