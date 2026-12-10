"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, useSyncExternalStore, type CSSProperties } from "react";
import { HwInput } from "@/components/handwriting/HandwritingField";
import { PageTitle } from "@/components/shell/Placeholder";
import { PenIcon } from "@/components/shell/icons";
import { getStore, type NoteLayout, type NoteType } from "@/lib/data";
import { journalTitle, setDearGod } from "@/lib/journal";
import { PAPERS, PATTERNS, effectivePattern, type PaperId, type PickablePattern } from "@/lib/paper";
import { parseYouTubeId, thumbnailUrl, watchUrl } from "@/lib/youtube";

type Creatable = "quick" | "journal" | "freeform" | "video";

const TYPES: {
  id: Creatable;
  label: string;
  desc: string;
  pattern: PickablePattern;
  paper: PaperId;
  text: string;
}[] = [
  { id: "quick", label: "Quick note", desc: "Catch a thought before it is gone", pattern: "dotted", paper: "white", text: "Remember to…" },
  { id: "journal", label: "Journal", desc: "One long page that keeps growing as you write. “Dear God, …”", pattern: "dotted", paper: "sepia", text: "Dear God," },
  { id: "freeform", label: "Freeform", desc: "Sermon notes and mind maps on an endless canvas", pattern: "dotted", paper: "white", text: "Sermon — " },
  { id: "video", label: "Watch & write", desc: "A YouTube video beside your notes", pattern: "grid", paper: "white", text: "Notes on the video…" },
];

const LATER = [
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

function patternStyle(kind: PickablePattern, paper: PaperId, big: boolean): CSSProperties {
  const rule = PAPERS[paper].rule;
  const dot = DOT[paper];
  const cell = big ? 24 : 12;
  switch (kind) {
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

const noopSubscribe = () => () => {};
const sectionTitle = "m-0 text-xs font-semibold uppercase tracking-[0.08em] text-text-muted";
const optionBase = "rounded-[14px] border-[1.5px] text-left";

export default function NewNotePage() {
  return (
    <Suspense fallback={null}>
      <NewNoteForm />
    </Suspense>
  );
}

function NewNoteForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [type, setType] = useState<Creatable>(() => {
    const t = params.get("type");
    return TYPES.some((x) => x.id === t) ? (t as Creatable) : "quick";
  });
  const [link, setLink] = useState("");
  const canPaste = useSyncExternalStore(noopSubscribe, () => !!navigator.clipboard?.readText, () => false);
  const [paperChoice, setPaperChoice] = useState<PaperId | null>(null);
  const [patternChoice, setPatternChoice] = useState<PickablePattern | null>(null);
  const [dear, setDear] = useState(true);
  const [layout, setLayout] = useState<NoteLayout>("page");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const def = TYPES.find((t) => t.id === type)!;
  const paper = paperChoice ?? def.paper;
  // A freeform video note starts on dots (an endless canvas); a page keeps the grid. A pattern the person picked wins.
  const pattern = effectivePattern(patternChoice ?? (type === "video" && layout === "freeform" ? "dotted" : def.pattern));
  const p = PAPERS[paper];
  const dateLabel = new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

  function pickType(id: Creatable) {
    setType(id);
    setPaperChoice(null);
    setPatternChoice(null);
  }

  const videoId = type === "video" ? parseYouTubeId(link) : null;

  async function pasteLink() {
    try {
      setLink((await navigator.clipboard.readText()).trim());
    } catch {
      setError("Could not read the clipboard. Paste the link into the field instead.");
    }
  }

  async function create() {
    if (type === "video" && !videoId) return;
    setBusy(true);
    setError(null);
    try {
      const note = await getStore().createNote({
        type: type as NoteType,
        title: type === "journal" ? journalTitle() : "",
        paper,
        pattern,
        ...(videoId ? { video_url: watchUrl(videoId), layout } : {}),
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

        {type === "video" && (
          <section className="flex flex-col gap-2.5" aria-labelledby="link-title">
            <h2 id="link-title" className={sectionTitle}>
              YouTube link
            </h2>
            <div className="flex gap-2">
              <HwInput
                type="text"
                inputMode="url"
                label="YouTube link"
                aria-label="YouTube link"
                placeholder="https://youtu.be/…"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={link}
                onChange={(e) => setLink(e.target.value)}
                wrapperClassName="relative block min-w-0 flex-1"
                className="h-12 w-full rounded-[14px] border border-border-soft bg-surface px-4 text-[15px] text-text placeholder:text-text-muted"
              />
              {canPaste && (
                <button
                  type="button"
                  onClick={pasteLink}
                  className="h-12 shrink-0 rounded-[14px] border border-border-soft bg-surface px-4 text-sm font-medium hover:bg-[#141414]"
                >
                  Paste link
                </button>
              )}
            </div>
            {videoId ? (
              <div className="flex items-center gap-3 rounded-[14px] border border-border-soft bg-surface p-2.5" data-testid="video-found">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbnailUrl(videoId)} alt="" width={120} height={68} className="h-[68px] w-[120px] shrink-0 rounded-lg bg-[#141414] object-cover" />
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-semibold text-[#86EFAC]">Video found</span>
                  <span className="text-xs text-text-muted">youtube.com · {videoId}</span>
                </span>
              </div>
            ) : (
              link.trim() !== "" && (
                <p role="alert" className="m-0 text-[13px] text-[#F5A3A3]">
                  That does not look like a YouTube link. Try one like youtu.be/… or youtube.com/watch?v=…
                </p>
              )
            )}
          </section>
        )}

        {type === "video" && (
          <section className="flex flex-col gap-2.5" aria-labelledby="layout-title">
            <h2 id="layout-title" className={sectionTitle}>
              Layout
            </h2>
            <div className="grid gap-2.5 sm:grid-cols-2" role="group" aria-label="Layout">
              {(
                [
                  { id: "page", label: "Page", desc: "A page you can zoom and move. Each line gets its video time." },
                  { id: "freeform", label: "Freeform canvas", desc: "An endless canvas with a map. Write anywhere." },
                ] as const
              ).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={layout === o.id}
                  data-testid={`layout-${o.id}`}
                  onClick={() => setLayout(o.id)}
                  className={`${optionBase} flex min-h-[66px] flex-col gap-[3px] px-4 py-3 ${
                    layout === o.id ? "border-accent bg-[#A78BFA14]" : "border-border-soft bg-surface"
                  }`}
                >
                  <span className="text-[15px] font-semibold">{o.label}</span>
                  <span className="text-[13px] leading-[18px] text-text-muted">{o.desc}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="flex flex-col gap-2.5" aria-labelledby="pattern-title">
          <h2 id="pattern-title" className={sectionTitle}>
            Paper pattern
          </h2>
          <div className="grid grid-cols-3 gap-2.5">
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
              <span className="text-xs text-text-muted">A faint salutation printed at the top of the page</span>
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
          disabled={busy || (type === "video" && !videoId)}
          className="flex h-[52px] items-center justify-center gap-2.5 rounded-[14px] bg-accent text-[15px] font-semibold text-on-accent disabled:opacity-60"
        >
          <PenIcon />
          {busy ? "Creating…" : "Create"}
        </button>
      </div>
    </div>
  );
}
