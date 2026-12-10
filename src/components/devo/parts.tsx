"use client";

// Presentational pieces of the devotional booklet. All of them draw on the note's paper colours.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { HwInput, HwTextarea } from "@/components/handwriting/HandwritingField";
import { VerseCard } from "@/components/bible/VerseCard";
import { CheckIcon } from "@/components/shell/icons";
import { DevoInk, type DevoInkProps } from "./DevoInk";
import { splitPassageRef } from "@/lib/devo/ref";
import type { ApplicationItem, Block, Devotional } from "@/lib/data/types";
import { PAPERS, type PaperId } from "@/lib/paper";
import { imeEnterGuard } from "@/lib/ime";

export type Tone = { ink: string; muted: string; accent: string; rule: string; page: string };

export function toneOf(paper: PaperId): Tone {
  const p = PAPERS[paper];
  return { ink: p.ink, muted: `${p.ink}B8`, accent: p.accent, rule: p.rule, page: p.page };
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform .15s" }}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/** Big serif section heading with a small label above it. */
export function SectionHeading(props: { tone: Tone; eyebrow?: string; id: string; children: ReactNode; right?: ReactNode }) {
  const { tone, eyebrow, id, children, right } = props;
  return (
    <div className="flex items-end gap-3">
      <div className="min-w-0 flex-1">
        {eyebrow && (
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: tone.accent }}>
            {eyebrow}
          </div>
        )}
        <h2 id={id} className="m-0 font-serif text-[30px] font-semibold leading-[1.15]" style={{ color: tone.ink }}>
          {children}
        </h2>
      </div>
      {right}
    </div>
  );
}

export function Rule({ tone }: { tone: Tone }) {
  return <hr className="m-0 border-0 border-t" style={{ borderColor: tone.rule }} />;
}

/** A chevron toggle row: the whole row is the button. */
export function Collapser(props: {
  tone: Tone;
  open: boolean;
  onToggle(): void;
  controls?: string;
  children: ReactNode;
  testId?: string;
}) {
  const { tone, open, onToggle, controls, children, testId } = props;
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      data-testid={testId}
      onClick={onToggle}
      className="flex min-h-11 w-full items-center gap-2 rounded-xl text-left"
      style={{ color: tone.ink }}
    >
      <span className="min-w-0 flex-1">{children}</span>
      <span style={{ color: tone.muted }}>
        <Chevron open={open} />
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// The passage
// ---------------------------------------------------------------------------

export function PassageBlock({ devo, paper }: { devo: Devotional; paper: PaperId }) {
  const tone = toneOf(paper);
  // Stored at import from bolls.life. Anything that is not ESV is ignored (the owner reads the ESV here).
  const chunks = devo.passage.filter((p) => p.translation === "ESV" && p.verses.length > 0);
  const refs = chunks.length === 0 && devo.passage_ref ? splitPassageRef(devo.passage_ref) : [];
  return (
    <section aria-labelledby="devo-passage" className="flex flex-col gap-4" data-testid="devo-passage">
      <SectionHeading
        tone={tone}
        id="devo-passage"
        eyebrow={devo.passage_ref ?? undefined}
        right={
          <span className="mb-1 rounded-full px-2.5 text-[12px] font-semibold leading-6" style={{ background: `${tone.accent}26`, color: tone.accent }}>
            ESV
          </span>
        }
      >
        The Passage
      </SectionHeading>
      {chunks.map((c, i) => (
        <div key={i} className="flex flex-col gap-1.5">
          {chunks.length > 1 && (
            <div className="font-serif text-[15px] font-semibold" style={{ color: tone.muted }}>
              {c.label}
            </div>
          )}
          <p className="m-0 font-serif text-[19px] leading-[1.75]" style={{ color: tone.ink }}>
            {c.verses.map((v, k) => (
              <span key={v.verse}>
                {k > 0 ? " " : ""}
                <sup className="mr-[3px] align-[0.45em] font-sans text-[11px] font-semibold leading-none" style={{ color: tone.accent }}>
                  {v.verse}
                </sup>
                {v.text}
              </span>
            ))}
          </p>
        </div>
      ))}
      {chunks.length === 0 &&
        refs.map((r, i) => <VerseCard key={i} reference={r} translation="ESV" paper={paper} />)}
      {chunks.length > 0 && (
        <div className="text-[12px]" style={{ color: tone.muted }}>
          ESV text from bolls.life
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Today's Word
// ---------------------------------------------------------------------------

export function ReadingBlock(props: { devo: Devotional; paper: PaperId; open: boolean; onToggle(): void }) {
  const { devo, paper, open, onToggle } = props;
  const tone = toneOf(paper);
  if (devo.reading.length === 0) return null;
  return (
    <section aria-labelledby="devo-word" className="flex flex-col gap-3" data-testid="devo-word">
      <SectionHeading
        tone={tone}
        id="devo-word"
        eyebrow={open ? "The reading" : "Tap to read"}
        right={
          <button
            type="button"
            aria-expanded={open}
            aria-controls="devo-word-body"
            aria-label={open ? "Hide today’s word" : "Show today’s word"}
            data-testid="word-toggle"
            onClick={onToggle}
            className="flex size-11 shrink-0 items-center justify-center rounded-full border"
            style={{ borderColor: tone.rule, color: tone.ink }}
          >
            <Chevron open={open} />
          </button>
        }
      >
        Today’s Word
      </SectionHeading>
      {open && (
        <div id="devo-word-body" className="flex flex-col gap-4">
          {devo.reading.map((p, i) => (
            <p key={i} className="m-0 font-serif text-[18px] leading-[1.75]" style={{ color: tone.ink }}>
              {p}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Writing areas
// ---------------------------------------------------------------------------

export function WritingArea(props: Omit<DevoInkProps, "label"> & { placeholder: string; label: string; empty: boolean; tone: Tone }) {
  const { placeholder, empty, tone, ...ink } = props;
  return (
    <div className="relative border-y" style={{ borderColor: tone.rule }}>
      <DevoInk {...ink} />
      {empty && (
        <span
          aria-hidden="true"
          data-testid="write-placeholder"
          className="pointer-events-none absolute left-6 top-5 font-serif text-[18px] italic"
          style={{ color: tone.ink, opacity: 0.38 }}
        >
          {placeholder}
        </span>
      )}
    </div>
  );
}

export function SmallButton(props: {
  tone: Tone;
  onClick(): void;
  disabled?: boolean;
  children: ReactNode;
  testId?: string;
  primary?: boolean;
  label?: string;
}) {
  const { tone, onClick, disabled, children, testId, primary, label } = props;
  const style: CSSProperties = primary
    ? { background: tone.accent, color: tone.page, borderColor: tone.accent }
    : { borderColor: tone.rule, color: tone.ink };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      aria-label={label}
      className="flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3.5 text-[14px] font-semibold disabled:opacity-50"
      style={style}
    >
      {children}
    </button>
  );
}

function AutoText(props: { value: string; onText(v: string): void; tone: Tone; label: string; testId?: string }) {
  const { value, onText, tone, label, testId } = props;
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <HwTextarea
      ref={ref}
      label={label}
      aria-label={label}
      data-testid={testId}
      rows={1}
      value={value}
      onChange={(e) => onText(e.target.value)}
      wrapperClassName="relative block w-full"
      className="block w-full resize-none rounded-xl border bg-transparent px-3.5 py-3 font-serif text-[18px] leading-[1.6]"
      style={{ borderColor: tone.rule, color: tone.ink }}
    />
  );
}

/** Recognised text for one writing section, under its ink. */
export function AsText(props: {
  tone: Tone;
  blocks: Block[];
  open: boolean;
  onToggle(): void;
  onText(id: string, text: string): void;
  name: string;
}) {
  const { tone, blocks, open, onToggle, onText, name } = props;
  if (blocks.length === 0) return null;
  return (
    <div className="flex flex-col gap-2 px-5 min-[640px]:px-8" data-testid={`as-text-${name}`}>
      <Collapser tone={tone} open={open} onToggle={onToggle}>
        <span className="text-[13px] font-semibold uppercase tracking-[0.1em]" style={{ color: tone.muted }}>
          As text
        </span>
      </Collapser>
      {open &&
        blocks.map((b, i) => (
          <AutoText key={b.id} tone={tone} value={b.text} onText={(t) => onText(b.id, t)} label={`${name} text, paragraph ${i + 1}`} testId={`as-text-field-${name}`} />
        ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Application checklist
// ---------------------------------------------------------------------------

export function ApplicationList(props: {
  tone: Tone;
  items: ApplicationItem[];
  onToggle(id: string): void;
  onEdit(id: string, text: string): void;
  onRemove(id: string): void;
  onAdd(text: string): void;
}) {
  const { tone, items, onToggle, onEdit, onRemove, onAdd } = props;
  const [draft, setDraft] = useState("");
  const submit = () => {
    if (!draft.trim()) return;
    onAdd(draft);
    setDraft("");
  };
  return (
    <div className="flex flex-col gap-3" data-testid="application">
      {items.length > 0 && (
        <ul className="m-0 flex list-none flex-col p-0" aria-label="Things to do">
          {items.map((it) => (
            <li key={it.id} className="flex items-center gap-1 border-b" style={{ borderColor: tone.rule }} data-testid="action-row">
              <button
                type="button"
                role="checkbox"
                aria-checked={it.done}
                aria-label={`${it.done ? "Mark not done" : "Mark done"}: ${it.text || "action"}`}
                onClick={() => onToggle(it.id)}
                className="flex size-11 shrink-0 items-center justify-center"
              >
                <span
                  className="flex size-[26px] items-center justify-center rounded-full border-2"
                  style={{
                    borderColor: it.done ? tone.accent : `${tone.ink}80`,
                    background: it.done ? tone.accent : "transparent",
                    color: tone.page,
                  }}
                >
                  {it.done && <CheckIcon size={15} strokeWidth={3} />}
                </span>
              </button>
              <HwInput
                label="Action"
                aria-label="Action text"
                value={it.text}
                onChange={(e) => onEdit(it.id, e.target.value)}
                wrapperClassName="relative block min-w-0 flex-1"
                className="h-12 w-full min-w-0 bg-transparent font-serif text-[19px]"
                style={{ color: tone.ink, opacity: it.done ? 0.55 : 1, textDecoration: it.done ? "line-through" : "none" }}
              />
              <button
                type="button"
                aria-label={`Delete action: ${it.text || "blank"}`}
                onClick={() => onRemove(it.id)}
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-[22px] leading-none"
                style={{ color: tone.muted }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {items.length === 0 && (
        <p className="m-0 font-serif text-[16px] italic" style={{ color: tone.muted }}>
          What will you do because of what you read today? Add small, concrete things.
        </p>
      )}
      <form
        onKeyDown={imeEnterGuard}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex items-center gap-2"
      >
        <HwInput
          label="New action"
          aria-label="Add an action"
          data-testid="add-action"
          placeholder="Add an action"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          enterKeyHint="done"
          wrapperClassName="relative block min-w-0 flex-1"
          className="h-12 w-full rounded-xl border bg-transparent px-3.5 font-serif text-[18px] placeholder:italic"
          style={{ borderColor: tone.rule, color: tone.ink }}
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          data-testid="add-action-submit"
          className="flex min-h-12 shrink-0 items-center justify-center rounded-xl px-4 text-[14px] font-semibold disabled:opacity-40"
          style={{ background: tone.accent, color: tone.page }}
        >
          Add
        </button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pray along
// ---------------------------------------------------------------------------

export function PrayAlong(props: { tone: Tone; text: string; open: boolean; onToggle(): void }) {
  const { tone, text, open, onToggle } = props;
  const paragraphs = text.split(/\n{2,}|\n/).map((p) => p.trim()).filter(Boolean);
  return (
    <div className="rounded-2xl border px-4 py-1" style={{ borderColor: tone.rule, background: `${tone.accent}12` }} data-testid="pray-along">
      <Collapser tone={tone} open={open} onToggle={onToggle} controls="pray-along-body" testId="pray-along-toggle">
        <span className="font-serif text-[18px] font-semibold">Pray along</span>
        <span className="ml-2 text-[13px]" style={{ color: tone.muted }}>
          {open ? "from Living Word NRA" : "tap to open"}
        </span>
      </Collapser>
      {open && (
        <div id="pray-along-body" className="flex flex-col gap-3 pb-3">
          {paragraphs.map((p, i) => (
            <p key={i} className="m-0 font-serif text-[18px] italic leading-[1.7]" style={{ color: tone.ink }}>
              {p}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
