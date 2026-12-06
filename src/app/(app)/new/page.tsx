"use client";

import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { PageTitle } from "@/components/shell/Placeholder";
import { PenIcon } from "@/components/shell/icons";
import { getStore, type NoteType } from "@/lib/data";
import { journalTitle, setDearGod } from "@/lib/journal";
import { PAPERS, PATTERNS, type PaperId, type PatternId } from "@/lib/paper";

type Creatable = "quick" | "journal" | "freeform";

const TYPES: {
  id: Creatable;
  label: string;
  desc: string;
  pattern: PatternId;
  paper: PaperId;
  text: string;
}[] = [
  { id: "quick", label: "Quick note", desc: "Catch a thought before it is gone", pattern: "grid", paper: "white", text: "Remember to…" },
  { id: "journal", label: "Journal", desc: "Prayers and long entries. “Dear God, …”", pattern: "lined", paper: "sepia", text: "Dear God," },
  { id: "freeform", label: "Freeform", desc: "Sermon notes and mind maps on an endless canvas", pattern: "dotted", paper: "white", text: "Sermon — " },
];

const LATER = [
  { label: "Watch & write", desc: "A YouTube video beside your notes" },
  { label: "Web clip", desc: "Save an excerpt from a link" },
];

const PAPER_DESC: Record<PaperId, string> = {
  sepia: "Warm, like a notebook",
  white: "Clean and bright",
  black: "Black, for night",
};

// Secondary tones (dot colour, muted text) from the design's paper table.
const DOT: Record<PaperId, string> = { sepia: "#C4AE85", white: "#C9C4B8", black: "#34343A" };
const MUTED: Record<PaperId, string> = { sepia: "#6B5A43", white: "#66625A", black: "#9A9A9A" };

function patternStyle(kind: PatternId, paper: PaperId, big: boolean): CSSProperties {
  const rule = PAPERS[paper].rule;
  const dot = DOT[paper];
  const g = big ? 40 : 14;
  const cell = big ? 24 : 12;
  switch (kind) {
    case "lined":
      return { backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${g - 1}px, ${rule} ${g - 1}px ${g}px)` };
    case "dotted":
      return { backgroundImage: `radial-gradient(${dot} 1.3px, transparent 1.8px)`, backgroundSize: `${cell}px ${cell}px` };
    case "grid":
      return {
        backgroundImage: `linear-gradient(${rule} 1px, transparent 1px), linear-gradient(90deg, ${rule} 1px, transparent 1px)`,
        backgroundSize: `${cell}px ${cell}px`,
      };
    default:
      return {};
  }
}

const sectionTitle = "m-0 text-xs font-semibold uppercase tracking-[0.08em] text-text-muted";
const optionBase = "rounded-[14px] border-[1.5px] text-left";

export default function NewNotePage() {
  const router = useRouter();
  const [type, setType] = useState<Creatable>("quick");
  const [paperChoice, setPaperChoice] = useState<PaperId | null>(null);
  const [patternChoice, setPatternChoice] = useState<PatternId | null>(null);
  const [dear, setDear] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const def = TYPES.find((t) => t.id === type)!;
  const paper = paperChoice ?? def.paper;
  const pattern = patternChoice ?? def.pattern;
  const p = PAPERS[paper];
  const dateLabel = new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

  function pickType(id: Creatable) {
    setType(id);
    setPaperChoice(null);
    setPatternChoice(null);
  }

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const note = await getStore().createNote({
        type: type as NoteType,
        title: type === "journal" ? journalTitle() : "",
        paper,
        pattern,
      });
      if (type === "journal") setDearGod(note.id, dear);
      router.push(`/note/?id=${encodeURIComponent(note.id)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the note.");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-8 lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-5">
        <PageTitle>New note</PageTitle>

        <section className="flex flex-col gap-2.5" aria-labelledby="type-title">
          <h2 id="type-title" className={sectionTitle}>
            What are you writing?
          </h2>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {TYPES.map((t) => {
              const on = t.id === type;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => pickType(t.id)}
                  className={`${optionBase} flex min-h-[66px] flex-col gap-[3px] px-4 py-3 ${
                    on ? "border-accent bg-[#A78BFA14]" : "border-border-soft bg-surface"
                  }`}
                >
                  <span className="text-[15px] font-semibold">{t.label}</span>
                  <span className="text-[13px] leading-[18px] text-text-muted">{t.desc}</span>
                </button>
              );
            })}
            {LATER.map((t) => (
              <button
                key={t.label}
                type="button"
                disabled
                className={`${optionBase} flex min-h-[66px] flex-col gap-[3px] border-border-soft bg-surface px-4 py-3 opacity-50`}
              >
                <span className="flex items-center gap-2 text-[15px] font-semibold">
                  {t.label}
                  <span className="rounded-full border border-border-strong px-2 text-[11px] font-medium leading-5 text-text-muted">
                    later
                  </span>
                </span>
                <span className="text-[13px] leading-[18px] text-text-muted">{t.desc}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-2.5" aria-labelledby="pattern-title">
          <h2 id="pattern-title" className={sectionTitle}>
            Paper pattern
          </h2>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {PATTERNS.map((q) => {
              const on = q.id === pattern;
              return (
                <button
                  key={q.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPatternChoice(q.id)}
                  className={`${optionBase} flex min-h-11 flex-col gap-1.5 bg-surface p-[7px] ${
                    on ? "border-accent" : "border-border-soft"
                  }`}
                >
                  <span
                    className="block h-[52px] rounded-lg"
                    style={{ backgroundColor: p.page, ...patternStyle(q.id, paper, false) }}
                  />
                  <span className="text-center text-sm font-medium">{q.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="flex flex-col gap-2.5" aria-labelledby="paper-title">
          <h2 id="paper-title" className={sectionTitle}>
            Paper colour{" "}
            <span className="font-normal normal-case tracking-normal">· the app itself stays black</span>
          </h2>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {(Object.keys(PAPERS) as PaperId[]).map((id) => {
              const o = PAPERS[id];
              const on = id === paper;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPaperChoice(id)}
                  className={`${optionBase} flex min-h-11 items-center gap-3 bg-surface py-[9px] pl-[9px] pr-3.5 ${
                    on ? "border-accent" : "border-border-soft"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="flex size-12 shrink-0 items-center justify-center rounded-[10px] font-hand text-[26px] shadow-[inset_0_0_0_1px_#3A3A3A]"
                    style={{ background: o.page, color: o.ink }}
                  >
                    Aa
                  </span>
                  <span className="flex flex-col gap-0.5">
                    <span className="text-sm font-semibold">{o.label}</span>
                    <span className="text-xs text-text-muted">{PAPER_DESC[id]}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {type === "journal" && (
          <button
            type="button"
            role="switch"
            aria-checked={dear}
            onClick={() => setDear((v) => !v)}
            className="flex min-h-[52px] items-center gap-3.5 rounded-[14px] border border-border-soft bg-surface px-4 text-left"
          >
            <span
              aria-hidden="true"
              className={`flex h-[26px] w-11 shrink-0 items-center rounded-[13px] p-[3px] ${
                dear ? "justify-end bg-accent" : "justify-start bg-[#4A4A4A]"
              }`}
            >
              <span className="size-5 rounded-full bg-white" />
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">Start with “Dear God,”</span>
              <span className="text-xs text-text-muted">A faint salutation printed at the top of the first page</span>
            </span>
          </button>
        )}
      </div>

      <div className="flex w-full shrink-0 flex-col gap-3.5 lg:w-[360px]">
        <span className={sectionTitle}>Preview</span>
        <div
          className="flex min-h-[220px] flex-1 flex-col gap-1.5 rounded-2xl p-[26px] shadow-[0_0_0_1px_#262626]"
          style={{ backgroundColor: p.page, ...patternStyle(pattern, paper, true) }}
        >
          <span className="text-xs" style={{ color: MUTED[paper] }}>
            {dateLabel} · {def.label}
          </span>
          <span className="font-hand text-[30px] leading-[40px]" style={{ color: p.ink }}>
            {type === "journal" && !dear ? "" : def.text}
          </span>
          <span className="font-hand text-[30px] leading-[40px] opacity-45" style={{ color: p.ink }} aria-hidden="true">
            |
          </span>
        </div>
        {error && (
          <p role="alert" className="rounded-[10px] border border-[#5A2A2A] bg-[#1A0D0D] px-3 py-2 text-[13px] text-[#F5A3A3]">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={create}
          disabled={busy}
          className="flex h-[52px] items-center justify-center gap-2.5 rounded-[14px] bg-accent text-[15px] font-semibold text-on-accent disabled:opacity-60"
        >
          <PenIcon />
          {busy ? "Creating…" : "Create"}
        </button>
      </div>
    </div>
  );
}
