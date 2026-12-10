"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Prayer } from "@/lib/data";
import { categoryColor, shortDate, waitedDays, waitedLabel } from "@/lib/prayers";
import { MoreIcon } from "@/components/note/noteIcons";

export type PrayerSource = { noteId: string; title: string };

function Check({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function CardMenu({ prayer, onEdit, onAnswer, onReopen, onDelete }: Pick<Props, "prayer" | "onEdit" | "onAnswer" | "onReopen" | "onDelete">) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  const item = "flex min-h-11 w-full items-center rounded-xl px-3 text-left text-sm hover:bg-[#141414]";
  const done = prayer.status === "answered";
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="More actions for this prayer"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex size-11 items-center justify-center rounded-full text-[#BDBDBD] hover:bg-[#141414] hover:text-white"
      >
        <MoreIcon size={20} />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Prayer actions"
          className="absolute right-0 top-full z-20 mt-1 flex w-52 flex-col rounded-2xl border border-[#262626] bg-[#0A0A0A] p-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.8)]"
        >
          <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); onEdit(); }}>
            Edit
          </button>
          {done ? (
            <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); onReopen(); }}>
              Reopen
            </button>
          ) : (
            <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); onAnswer(); }}>
              Mark answered
            </button>
          )}
          <button type="button" role="menuitem" className={`${item} text-[#F87171]`} onClick={() => { setOpen(false); onDelete(); }}>
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

type Props = {
  prayer: Prayer;
  /** Entrance motion for this card (stagger on first load, scale-in for a new one). */
  motion?: { className?: string; style?: CSSProperties };
  /** The card is leaving this list (answered or reopened): it collapses out. */
  leaving?: boolean;
  source?: PrayerSource;
  onPrayed(): void;
  onAnswer(): void;
  onReopen(): void;
  onEdit(): void;
  onDelete(): void;
};

export function PrayerCard(props: Props) {
  const { prayer: p, source, onPrayed, onAnswer, onReopen, motion, leaving } = props;
  const done = p.status === "answered";
  const ref = useRef<HTMLLIElement>(null);
  // Tapping "I prayed" pops the heart and ticks the count; neither plays on first render.
  const [beat, setBeat] = useState(0);
  const [lastCount, setLastCount] = useState(p.prayed_count);
  if (lastCount !== p.prayed_count) {
    setLastCount(p.prayed_count);
    setBeat((b) => b + 1);
  }
  // The collapse animates height from the card's current height (set before it paints).
  useLayoutEffect(() => {
    if (leaving && ref.current) ref.current.style.setProperty("--m-h", `${ref.current.offsetHeight}px`);
  }, [leaving]);
  const color = p.category ? categoryColor(p.category) : null;
  const waited = waitedDays(p);
  return (
    <li
      ref={ref}
      data-testid="prayer-card"
      data-status={p.status}
      data-leaving={leaving ? "" : undefined}
      className={`flex gap-3 rounded-[14px] border border-[#1F1F1F] bg-[#0A0A0A] p-3.5 md:gap-3.5 md:px-4 ${
        leaving ? "m-collapse" : (motion?.className ?? "")
      }`}
      style={leaving ? undefined : motion?.style}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? "Mark as still praying" : "Mark as answered"}
        onClick={done ? onReopen : onAnswer}
        className={`relative mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border-[1.5px] text-[#0A0A0A] before:absolute before:-inset-2 before:content-[''] ${
          done ? "border-[#86D9A8] bg-[#86D9A8]" : "border-[#6A6A6A] bg-transparent"
        }`}
      >
        {done && <Check />}
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span
          className={`font-serif text-[18px] leading-[26px] md:text-[20px] md:leading-7 ${done ? "text-[#9A9A9A]" : "text-[#ECE6D6]"}`}
          style={{ overflowWrap: "anywhere" }}
        >
          {p.text}
        </span>
        {done && (
          <span className="text-[13px] leading-[19px] text-[#86D9A8] md:text-sm md:leading-5">
            Answered {p.answered_at ? shortDate(p.answered_at) : ""}
            {p.answer_note ? `: ${p.answer_note}` : ""}
            {waited !== null ? ` · waited ${waitedLabel(waited)}` : ""}
          </span>
        )}
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9A9A9A]">
          {p.category && color && (
            <span className="rounded-[11px] px-[9px] font-medium leading-[22px]" style={{ color, background: `${color}1F` }}>
              {p.category}
            </span>
          )}
          <span>Since {shortDate(p.created_at)}</span>
          <span aria-hidden="true">·</span>
          <span data-testid="prayed-count">
            Prayed{" "}
            <span key={beat} className={`inline-block ${beat > 0 ? "m-tick" : ""}`}>
              {p.prayed_count}
            </span>
            ×
          </span>
          {p.block_id &&
            (source ? (
              <Link
                href={`/note/?id=${encodeURIComponent(source.noteId)}&view=text`}
                className="relative text-[#C4B5FD] underline before:absolute before:-inset-y-3 before:inset-x-0 before:content-['']"
              >
                {source.title.trim() || "Untitled"}
              </Link>
            ) : (
              <span>From a note</span>
            ))}
        </span>
        <div className="-mb-1 flex items-center gap-1 pt-1">
          {!done && (
            <button
              type="button"
              onClick={onPrayed}
              className="flex h-11 items-center gap-2 rounded-xl border border-[#2A2A2A] px-4 text-sm font-medium hover:bg-[#141414]"
            >
              <span key={beat} aria-hidden="true" className={`inline-block text-[#F49AD0] ${beat > 0 ? "m-pop" : ""}`}>
                ♥
              </span>
              I prayed
            </button>
          )}
          <span className="ml-auto" />
          <CardMenu {...props} />
        </div>
      </div>
    </li>
  );
}
