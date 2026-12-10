"use client";

import { Backlinks } from "@/components/links/Backlinks";
import { LinkSuggestions } from "@/components/links/LinkSuggestions";
import { LinkedParagraph } from "@/components/links/LinkedParagraph";
import { useTitleIndex } from "@/components/links/useTitleIndex";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { DUR, exitMs, useListMotion } from "@/lib/motion";
import { getStore, type BibleTranslation, type Block, type Link, type Note, type Tag, type VerseRef } from "@/lib/data";
import { linkBus } from "@/lib/links/bus";
import { linksTo, normTitle } from "@/lib/links/parse";
import { createQuickNote, type LinkStore } from "@/lib/links/service";
import { PAPERS } from "@/lib/paper";
import { normalizeTagName } from "@/lib/blocks";
import { ConvertIcon, LinkIcon, PlusSmallIcon, TagIcon } from "./noteIcons";
import { PrayerBadge, PrayerHint, paperTone } from "./PrayerControls";
import { VerseList } from "./VerseList";

/** Extends a small chip's touch target to 44px without changing how it looks. */
const HIT = "relative before:absolute before:-inset-x-1 before:-inset-y-2 before:content-['']";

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
  /** Accept or dismiss a "Link to “Title”?" suggestion read from handwriting. */
  onAcceptLink?(blockId: string, title: string): void;
  onDismissLink?(blockId: string, title: string): void;
}

/** How long a block that was jumped to (from a backlink) stays highlighted. */
const FLASH_MS = 2600;

export function TextView(p: TextViewProps) {
  const titles = useTitleIndex();
  const params = useSearchParams();
  const focusBlock = params.get("block");
  const [flash, setFlash] = useState<string | null>(null);
  const jumped = useRef<string | null>(null);

  // Arrived from a backlink (&block=<id>): scroll to that paragraph and highlight it for a moment.
  useEffect(() => {
    if (!focusBlock || jumped.current === focusBlock) return;
    if (!p.blocks.some((b) => b.id === focusBlock)) return;
    const el = document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(focusBlock)}"]`);
    if (!el) return;
    jumped.current = focusBlock;
    el.scrollIntoView({ block: "center" });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off highlight when the block first appears
    setFlash(focusBlock);
    const t = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(t);
  }, [focusBlock, p.blocks]);

  const createNote = async (title: string): Promise<Note | null> => {
    try {
      const note = await createQuickNote(getStore() as LinkStore, title);
      titles.refresh();
      return note;
    } catch (err) {
      console.error("create note failed", err);
      return null;
    }
  };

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
                const flashing = flash === b.id;
                const linkSuggestions = b.suggested_links.filter((t) => !linksTo(b.text, t));
                const real = (p.blockTags[b.id] ?? []).map((id) => tagById.get(id)).filter((t): t is Tag => Boolean(t));
                const have = new Set(real.map((t) => t.name.toLowerCase()));
                const suggested = b.suggested_tags.filter((s) => !have.has(normalizeTagName(s)));
                const linkCount = p.links.filter((l) => l.from_block_id === b.id).length;
                const ref = p.long ? `${n + 1}` : `${i + 1}.${n + 1}`;
                return (
                  <div
                    key={b.id}
                    data-testid="text-block"
                    data-block-id={b.id}
                    data-flash={flashing ? "true" : undefined}
                    className="flex items-start gap-2"
                  >
                    <span
                      className="hidden w-7 shrink-0 pt-[14px] text-right font-mono text-[11px] sm:block"
                      style={{ color: paper.ink, opacity: 0.55 }}
                    >
                      {ref}
                    </span>
                    <div
                      className="min-w-0 flex-1 rounded-xl border-[1.5px] px-3.5 pb-2 pt-0.5"
                      style={{
                        borderColor: selected || flashing ? paper.accent : "transparent",
                        background: selected ? `${paper.accent}14` : flashing ? `${paper.accent}2E` : "transparent",
                        transition: "background-color 600ms ease, border-color 600ms ease",
                      }}
                    >
                      <LinkedParagraph
                        value={b.text}
                        label={`Paragraph ${ref}`}
                        noteId={p.note.id}
                        onChange={(v) => p.onSetText(b.id, v)}
                        resolve={titles.resolve}
                        onCreateNote={async (title) => {
                          const note = await createNote(title);
                          // Save the paragraph again so the new note's link row is created.
                          if (note) p.onSetText(b.id, b.text);
                          return note;
                        }}
                      />
                      {linkSuggestions.length > 0 && (
                        <LinkSuggestions
                          titles={linkSuggestions}
                          exists={(t) => titles.index.has(normTitle(t))}
                          onAccept={(t) => (p.onAcceptLink ?? ((id, x) => linkBus.emit({ type: "accept", blockId: id, title: x })))(b.id, t)}
                          onDismiss={(t) => (p.onDismissLink ?? ((id, x) => linkBus.emit({ type: "dismiss", blockId: id, title: x })))(b.id, t)}
                          accent={paper.accent}
                          fg={paper.ink}
                        />
                      )}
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
      <Backlinks noteId={p.note.id} noteTitle={p.note.title} variant="page" />
    </div>
  );
}
