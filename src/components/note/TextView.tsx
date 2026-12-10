"use client";

import { HwTextarea } from "@/components/handwriting/HandwritingField";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { DUR, exitMs, useListMotion } from "@/lib/motion";
import type { BibleTranslation, Block, Link, Note, Tag, VerseRef } from "@/lib/data";
import { PAPERS } from "@/lib/paper";
import { normalizeTagName } from "@/lib/blocks";
import { ConvertIcon, LinkIcon, PlusSmallIcon, TagIcon } from "./noteIcons";
import { PrayerBadge, PrayerHint, paperTone } from "./PrayerControls";
import { VerseList } from "./VerseList";

/** Extends a small chip's touch target to 44px without changing how it looks. */
const HIT = "relative before:absolute before:-inset-x-1 before:-inset-y-2 before:content-['']";

function AutoText(props: { value: string; label: string; onChange(v: string): void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const size = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };
  useLayoutEffect(size, [props.value]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(size);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <HwTextarea
      ref={ref}
      label={props.label}
      rows={1}
      value={props.value}
      aria-label={props.label}
      spellCheck
      onChange={(e) => props.onChange(e.target.value)}
      className="block w-full resize-none overflow-hidden rounded-lg bg-transparent px-0 py-2 font-serif text-[19px] leading-[30px] text-[color:var(--pi)] outline-offset-2 focus-visible:outline-2 focus-visible:outline-[color:var(--pa)]"
    />
  );
}

/** AI-suggested tag chip. Accepting morphs it from dashed to filled before the tag is added. */
function SuggestedTag({ name, paper, onAccept }: { name: string; paper: { accent: string; page: string }; onAccept(): void }) {
  const [accepted, setAccepted] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      onClick={() => {
        if (accepted) return;
        setAccepted(true);
        timer.current = window.setTimeout(onAccept, exitMs(DUR.base));
      }}
      aria-label={`Add suggested tag ${name}`}
      title="Suggested by AI. Tap to add"
      className={`${HIT} m-chip flex h-7 items-center gap-1 rounded-full border border-dashed pl-2 pr-2.5 text-xs font-medium`}
      style={{
        borderColor: paper.accent,
        background: accepted ? paper.accent : "transparent",
        color: accepted ? paper.page : paper.accent,
      }}
    >
      <PlusSmallIcon />#{name}
    </button>
  );
}

export interface TextViewProps {
  note: Note;
  /** Number of pages and whether each has ink. */
  pageInk: boolean[];
  pageIds: Array<string | undefined>;
  /** A long journal entry: one tall sheet with every paragraph in order, no page numbers. */
  long?: boolean;
  blocks: Block[];
  blockTags: Record<string, string[]>;
  tags: Tag[];
  links: Link[];
  selectedId: string | null;
  readingPage: number | null;
  verseRefs: Record<string, VerseRef[]>;
  translation: BibleTranslation;
  categories: string[];
  onTrackPrayer(blockId: string, category: string | null): void;
  onDismissPrayer(blockId: string): void;
  onOpenBlock(id: string): void;
  onSetText(id: string, text: string): void;
  onAccept(blockId: string, name: string): void;
  onReadPage(index: number): void;
}

export function TextView(p: TextViewProps) {
  const paper = PAPERS[p.note.paper];
  const tagById = new Map(p.tags.map((t) => [t.id, t]));
  const tone = paperTone(p.note.paper);
  const tagMotion = useListMotion(
    p.blocks.flatMap((b) => (p.blockTags[b.id] ?? []).map((id) => `${b.id}:${id}`)),
    "none",
  );
  const cardStyle = {
    background: paper.page,
    color: paper.ink,
    boxShadow: `0 0 0 1px ${paper.rule}`,
    "--pi": paper.ink,
    "--pa": paper.accent,
  } as CSSProperties;

  return (
    <div className="flex flex-col gap-4" data-testid="text-view">
      {p.pageInk.map((hasInk, i) => {
        const pageId = p.pageIds[i];
        const list = p.blocks.filter((b) => pageId !== undefined && b.page_id === pageId).sort((a, b) => a.order - b.order);
        const reading = p.readingPage === i;
        return (
          <section
            key={i}
            data-testid={`text-page-${i}`}
            data-page-index={i}
            aria-label={p.long ? "Journal entry text" : `Page ${i + 1} text`}
            className="rounded-2xl px-4 pb-5 pt-5 sm:px-8"
            style={cardStyle}
          >
            <div className="mx-auto flex w-full max-w-[calc(65ch+3rem)] flex-col gap-1">
              {list.length === 0 && (
                <div className="flex flex-col items-start gap-3 py-6 sm:pl-8">
                  <p className="m-0 font-serif text-[19px] italic" style={{ color: paper.ink, opacity: 0.75 }}>
                    {hasInk ? "Not converted yet" : p.long ? "Nothing written yet" : "Nothing written on this page yet"}
                  </p>
                  {hasInk && (
                    <button
                      type="button"
                      onClick={() => p.onReadPage(i)}
                      disabled={reading}
                      className="flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-60"
                      style={{ background: paper.accent, color: paper.page }}
                    >
                      <ConvertIcon />
                      {reading ? "Reading…" : "Convert to text"}
                    </button>
                  )}
                </div>
              )}
              {list.map((b, n) => {
                const selected = p.selectedId === b.id;
                const real = (p.blockTags[b.id] ?? []).map((id) => tagById.get(id)).filter((t): t is Tag => Boolean(t));
                const have = new Set(real.map((t) => t.name.toLowerCase()));
                const suggested = b.suggested_tags.filter((s) => !have.has(normalizeTagName(s)));
                const linkCount = p.links.filter((l) => l.from_block_id === b.id).length;
                const ref = p.long ? `${n + 1}` : `${i + 1}.${n + 1}`;
                return (
                  <div key={b.id} data-testid="text-block" data-block-id={b.id} className="flex items-start gap-2">
                    <span
                      className="hidden w-7 shrink-0 pt-[14px] text-right font-mono text-[11px] sm:block"
                      style={{ color: paper.ink, opacity: 0.55 }}
                    >
                      {ref}
                    </span>
                    <div
                      className="min-w-0 flex-1 rounded-xl border-[1.5px] px-3.5 pb-2 pt-0.5"
                      style={{
                        borderColor: selected ? paper.accent : "transparent",
                        background: selected ? `${paper.accent}14` : "transparent",
                      }}
                    >
                      <AutoText value={b.text} label={`Paragraph ${ref}`} onChange={(v) => p.onSetText(b.id, v)} />
                      {(real.length > 0 || suggested.length > 0 || linkCount > 0) && (
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-3 pb-1 pt-1">
                          {real.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => p.onOpenBlock(b.id)}
                              aria-label={`Tag ${t.name}. Open tags and links`}
                              className={`${HIT} h-7 rounded-full px-2.5 text-xs font-medium ${tagMotion(`${b.id}:${t.id}`, 0).className ?? ""}`}
                              style={{ background: paper.accent, color: paper.page }}
                            >
                              #{t.name}
                            </button>
                          ))}
                          {suggested.map((s) => (
                            <SuggestedTag key={s} name={s} paper={paper} onAccept={() => p.onAccept(b.id, s)} />
                          ))}
                          {linkCount > 0 && (
                            <button
                              type="button"
                              onClick={() => p.onOpenBlock(b.id)}
                              aria-label={`${linkCount} ${linkCount === 1 ? "link" : "links"}. Open tags and links`}
                              className={`${HIT} flex h-7 items-center gap-1 rounded-full px-1.5 text-xs font-medium`}
                              style={{ color: paper.ink, opacity: 0.75 }}
                            >
                              <LinkIcon size={13} />
                              {linkCount}
                            </button>
                          )}
                        </div>
                      )}
                      {(b.is_prayer || b.suggested_prayer) && (
                        <div className="flex flex-wrap items-center gap-2 pb-1.5 pt-1">
                          {b.is_prayer ? (
                            <PrayerBadge tone={tone} />
                          ) : (
                            <PrayerHint
                              categories={p.categories}
                              tone={tone}
                              onTrack={(c) => p.onTrackPrayer(b.id, c)}
                              onDismiss={() => p.onDismissPrayer(b.id)}
                            />
                          )}
                        </div>
                      )}
                      <VerseList
                        refs={p.verseRefs[b.id] ?? []}
                        translation={p.translation}
                        paper={p.note.paper}
                        accent={paper.accent}
                        fg={paper.ink}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => p.onOpenBlock(b.id)}
                      aria-label={`Tags and links for paragraph ${ref}`}
                      aria-haspopup="dialog"
                      className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-[color:var(--pa)]"
                      style={{ color: paper.accent }}
                    >
                      <TagIcon size={18} />
                    </button>
                  </div>
                );
              })}
              {list.length > 0 && !p.long && (
                <span className="flex items-center justify-end gap-1.5 pt-2 text-xs" style={{ opacity: 0.6 }}>
                  Page {i + 1} of {p.pageInk.length}
                </span>
              )}
              {list.length === 0 && p.pageInk.length > 1 && !p.long && (
                <span className="self-end pt-2 text-xs" style={{ opacity: 0.6 }}>
                  Page {i + 1} of {p.pageInk.length}
                </span>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
