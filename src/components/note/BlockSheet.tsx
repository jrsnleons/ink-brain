"use client";

import { HwInput } from "@/components/handwriting/HandwritingField";
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { getStore, type Block } from "@/lib/data";
import { LinkSuggestions } from "@/components/links/LinkSuggestions";
import { NoteMatchList } from "@/components/links/NoteMatchList";
import { useNoteMatches, type MatchItem } from "@/components/links/useNoteMatches";
import { useTitleIndex } from "@/components/links/useTitleIndex";
import { createQuickNote, type LinkStore } from "@/lib/links/service";
import { linksTo, normTitle, parseWikilinks } from "@/lib/links/parse";
import { normalizeTagName, tagColor, visibleSuggestions } from "@/lib/blocks";
import { useFocusTrap } from "@/components/ui/useFocusTrap";
import { DUR, exitMs, useChangedSinceMount, useExit, useExitList, useListMotion } from "@/lib/motion";
import { CheckSmallIcon, CloseIcon, LinkIcon, PlusSmallIcon } from "./noteIcons";
import { CHROME_TONE, PrayerHint, PrayerTrackForm } from "./PrayerControls";
import { VerseList } from "./VerseList";
import type { Knowledge } from "./useKnowledge";
import { isComposingKey } from "@/lib/ime";

const label = "text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9A9A9A]";
/** Keeps a 32px chip looking like the design while its touch target is 44px. */
const HIT = "relative before:absolute before:-inset-x-1 before:-inset-y-[6px] before:content-['']";

/** AI-suggested tag. Tapping the chip morphs it from dashed to filled, then the tag is added. */
function SuggestedChip({ name, onAccept, onDismiss }: { name: string; onAccept(): void; onDismiss(): void }) {
  const [accepted, setAccepted] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const c = tagColor({ name, color: null });
  const accept = () => {
    if (accepted) return;
    setAccepted(true);
    timer.current = window.setTimeout(onAccept, exitMs(DUR.base));
  };
  return (
    <li className="flex items-center">
      <button
        type="button"
        onClick={accept}
        aria-label={`Add suggested tag ${name}`}
        className={`${HIT} m-chip flex h-8 items-center gap-1.5 rounded-l-2xl border border-r-0 border-dashed pl-2.5 pr-1.5 text-[13px]`}
        style={accepted ? { borderColor: "transparent", background: `${c}1F`, color: c } : { borderColor: "#4A4A4A", color: "#D6D6D6" }}
      >
        <PlusSmallIcon />#{name}
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={`Dismiss suggestion ${name}`}
        className={`${HIT} m-chip flex h-8 w-8 items-center justify-center rounded-r-2xl border border-l-0 border-dashed hover:text-white`}
        style={accepted ? { borderColor: "transparent", background: `${c}1F`, color: c } : { borderColor: "#4A4A4A", color: "#9A9A9A" }}
      >
        <CloseIcon size={12} />
      </button>
    </li>
  );
}

function TagCombobox({ block, knowledge }: { block: Block; knowledge: Knowledge }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const clean = normalizeTagName(q);
  const onBlock = useMemo(() => new Set(knowledge.blockTags[block.id] ?? []), [knowledge.blockTags, block.id]);

  const options = useMemo(() => {
    const matches = knowledge.tags
      .filter((t) => !onBlock.has(t.id) && (!clean || t.name.toLowerCase().includes(clean)))
      .slice(0, 6)
      .map((t) => ({ key: t.id, name: t.name, create: false }));
    const exists = knowledge.tags.some((t) => t.name.toLowerCase() === clean);
    if (clean && !exists) matches.push({ key: "__create", name: clean, create: true });
    return matches;
  }, [knowledge.tags, onBlock, clean]);

  const choose = (name: string) => {
    void knowledge.addTag(block.id, name);
    setQ("");
    setOpen(false);
    setActive(0);
  };

  const showList = open && options.length > 0;
  const activeIndex = Math.min(active, Math.max(0, options.length - 1));
  return (
    <div className="relative" data-combobox-open={showList ? "true" : "false"}>
      <HwInput
        label="Add tag"
        role="combobox"
        aria-label="Add tag"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList ? `${listId}-${activeIndex}` : undefined}
        value={q}
        placeholder="Add tag"
        autoComplete="off"
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (isComposingKey(e)) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(options.length - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            const pick = showList ? options[activeIndex] : undefined;
            if (pick) choose(pick.name);
            else if (clean) choose(clean);
          } else if (e.key === "Escape" && showList) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
        className="h-11 w-full rounded-xl border border-[#262626] bg-black px-3.5 text-sm text-[#EDEDED] placeholder:text-[#6B6B6B]"
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Tags"
          className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-xl border border-[#262626] bg-[#0D0D0D] shadow-[0_8px_30px_rgba(0,0,0,0.8)]"
        >
          {options.map((o, i) => (
            <li
              key={o.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === activeIndex}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(o.name);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex min-h-11 cursor-pointer items-center gap-2 px-3.5 text-sm ${
                i === activeIndex ? "bg-[#1C1C1C] text-white" : "text-[#D6D6D6]"
              }`}
            >
              {o.create ? (
                <>
                  <PlusSmallIcon />
                  Create #{o.name}
                </>
              ) : (
                <>
                  <span className="size-2.5 rounded-full" style={{ background: tagColor({ name: o.name, color: null }) }} />#{o.name}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** "Link to a note…": the same suggestion list as typing [[ in a paragraph. Choosing appends [[Title]] to the paragraph's text. */
function NotePicker({ block, currentNoteId, knowledge }: { block: Block; currentNoteId: string; knowledge: Knowledge }) {
  const [q, setQ] = useState("");
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const linked = useMemo(
    () => new Set(knowledge.links.filter((l) => l.from_block_id === block.id && l.to_note_id).map((l) => l.to_note_id)),
    [knowledge.links, block.id],
  );
  const matches = useNoteMatches(q, { excludeNoteId: currentNoteId, limit: 8 });
  const items = matches.filter((m) => m.kind === "create" || !linked.has(m.note.id));
  const activeIndex = Math.min(active, Math.max(0, items.length - 1));

  const pick = async (m: MatchItem) => {
    setQ("");
    setActive(0);
    const note = m.kind === "note" ? m.note : await createQuickNote(getStore() as LinkStore, m.title).catch(() => null);
    if (note) await knowledge.linkNote(block.id, note);
  };

  return (
    <div className="flex flex-col gap-2" data-combobox-open={focused && q && items.length > 0 ? "true" : "false"}>
      <HwInput
        label="Link to a note"
        type="search"
        role="combobox"
        aria-label="Link to a note"
        aria-expanded={items.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={items.length > 0 ? `${listId}-${activeIndex}` : undefined}
        placeholder="Link to a note…"
        autoComplete="off"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(e) => {
          if (isComposingKey(e)) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(items.length - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === "Enter" && items[activeIndex]) {
            e.preventDefault();
            void pick(items[activeIndex]);
          } else if (e.key === "Escape" && q) {
            e.stopPropagation();
            setQ("");
          }
        }}
        className="h-11 w-full rounded-xl border border-[#262626] bg-black px-3.5 text-sm text-[#EDEDED] placeholder:text-[#6B6B6B]"
      />
      {items.length > 0 ? (
        <NoteMatchList id={listId} items={items} active={activeIndex} onPick={(m) => void pick(m)} onHover={setActive} />
      ) : (
        <p className="m-0 text-xs text-[#9A9A9A]">{q ? "No other notes match." : "Type a note's title to link this paragraph to it."}</p>
      )}
    </div>
  );
}

function PrayerSection({ block, knowledge, titleId }: { block: Block; knowledge: Knowledge; titleId: string }) {
  const [open, setOpen] = useState(false);
  const justTracked = useChangedSinceMount(block.is_prayer);
  return (
    <section aria-labelledby={`${titleId}-prayer`} className="flex flex-col gap-3 border-t border-[#1A1A1A] pt-4">
      <h3 id={`${titleId}-prayer`} className={`m-0 ${label}`}>
        Prayer
      </h3>
      {block.is_prayer ? (
        <Link
          href="/prayers/"
          className={`flex min-h-12 items-center gap-3 rounded-xl border border-[#1C1C1C] bg-[#0D0D0D] px-3.5 text-sm ${justTracked ? "m-pop-in" : ""}`}
        >
          <span aria-hidden="true" className={`flex size-5 shrink-0 items-center justify-center rounded-md bg-accent text-on-accent`}>
            <CheckSmallIcon size={12} />
          </span>
          <span className="flex-1">Tracked · open in Prayers</span>
        </Link>
      ) : (
        <>
          {block.suggested_prayer && (
            <PrayerHint
              categories={knowledge.categories}
              tone={CHROME_TONE}
              onTrack={(c) => void knowledge.trackPrayer(block.id, c)}
              onDismiss={() => void knowledge.dismissPrayer(block.id)}
            />
          )}
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="flex min-h-12 items-center gap-3 rounded-xl border border-[#1C1C1C] bg-[#0D0D0D] px-3.5 text-left"
          >
            <span aria-hidden="true" className="size-5 shrink-0 rounded-md border-[1.5px] border-[#7A7A7A]" />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">Track as prayer request</span>
              <span className="text-xs text-[#9A9A9A]">Shows on Home until answered</span>
            </span>
          </button>
          {open && (
            <PrayerTrackForm
              categories={knowledge.categories}
              tone={CHROME_TONE}
              onCancel={() => setOpen(false)}
              onSubmit={(c) => {
                setOpen(false);
                void knowledge.trackPrayer(block.id, c);
              }}
            />
          )}
        </>
      )}
    </section>
  );
}

export function BlockSheet(props: {
  block: Block;
  /** Label such as "1.2" */
  refLabel: string;
  noteId: string;
  knowledge: Knowledge;
  onClose(): void;
}) {
  const { block, refLabel, noteId, knowledge, onClose: closeNow } = props;
  const { closing, exit } = useExit(240);
  const onClose = useCallback(() => exit(closeNow), [exit, closeNow]);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  const close = useCallback(() => {
    // Esc closes an open tag suggestion list first.
    const combo = panelRef.current?.querySelector('[data-combobox-open="true"]');
    if (combo) return;
    onClose();
  }, [onClose]);
  useFocusTrap(panelRef, true, close);

  const tagById = new Map(knowledge.tags.map((t) => [t.id, t]));
  const real = (knowledge.blockTags[block.id] ?? []).flatMap((id) => {
    const t = tagById.get(id);
    return t ? [t] : [];
  });
  const suggested = visibleSuggestions(block.suggested_tags, real.map((t) => t.name));
  const links = knowledge.links.filter((l) => l.from_block_id === block.id);
  const titles = useTitleIndex();
  const suggestedLinks = block.suggested_links.filter((t) => !linksTo(block.text, t));
  // [[Titles]] written in this paragraph that are not notes yet.
  const unresolved = parseWikilinks(block.text).filter((l) => !titles.resolve(l)).map((l) => l.target);
  const unresolvedUnique = unresolved.filter((t, i) => unresolved.findIndex((u) => normTitle(u) === normTitle(t)) === i);
  const chips = useExitList(real, (t) => t.id);
  const chipMotion = useListMotion(real.map((t) => t.id), "none");

  return (
    <div className="fixed inset-0 z-50" data-testid="block-sheet-root">
      <div className="m-backdrop absolute inset-0 bg-black/60" aria-hidden="true" data-closing={closing ? "" : undefined} data-testid="block-sheet-backdrop" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid="block-sheet"
        data-closing={closing ? "" : undefined}
        className="m-sheet absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col gap-[18px] overflow-y-auto overscroll-contain rounded-t-2xl border-t border-[#1A1A1A] bg-[#050505] p-5 pb-[calc(20px+env(safe-area-inset-bottom))] shadow-[0_-16px_50px_rgba(0,0,0,0.9)] md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[360px] md:rounded-none md:border-l md:border-t-0 md:pb-5"
      >
        <span aria-hidden="true" className="mx-auto -mt-2 h-1 w-10 shrink-0 rounded-full bg-[#2A2A2A] md:hidden" />
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="m-0 font-serif text-lg font-semibold">
            This paragraph
          </h2>
          <span className="rounded-md bg-[#161616] px-2 py-[3px] font-mono text-xs text-accent">{refLabel}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 ml-auto flex size-11 shrink-0 items-center justify-center rounded-full text-[#BDBDBD] hover:bg-[#141414] hover:text-white"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="flex flex-col gap-1.5 rounded-xl border border-[#1C1C1C] bg-[#0D0D0D] px-3.5 py-3">
          <span className={label}>Text</span>
          <p className="m-0 line-clamp-6 whitespace-pre-wrap text-sm leading-[21px] text-[#D6D6D6]" data-testid="sheet-text">
            {block.text || "Empty"}
          </p>
        </div>

        <section aria-labelledby={`${titleId}-tags`} className="flex flex-col gap-3">
          <h3 id={`${titleId}-tags`} className={`m-0 ${label}`}>
            Tags
          </h3>
          {chips.length > 0 ? (
            <ul aria-label="Tags on this paragraph" className="m-0 flex list-none flex-wrap gap-x-1.5 gap-y-3 p-0">
              {chips.map(({ item: t, leaving }) => {
                const c = tagColor(t);
                return (
                  <li key={t.id} className={leaving ? "m-leave" : chipMotion(t.id, 0).className}>
                    <button
                      type="button"
                      onClick={() => void knowledge.removeTag(block.id, t.id)}
                      aria-label={`Remove tag ${t.name}`}
                      className={`${HIT} flex h-8 items-center gap-1.5 rounded-2xl pl-3 pr-2 text-[13px] font-medium`}
                      style={{ color: c, background: `${c}1F` }}
                    >
                      #{t.name}
                      <CloseIcon />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="m-0 text-xs text-[#9A9A9A]">No tags yet.</p>
          )}

          {suggested.length > 0 && (
            <div className="flex flex-col gap-3" data-testid="suggested-tags">
              <span className="text-xs text-[#9A9A9A]">Suggested by AI · never added without you</span>
              <ul aria-label="Suggested tags" className="m-0 flex list-none flex-wrap gap-x-1.5 gap-y-3 p-0">
                {suggested.map((s) => (
                  <SuggestedChip
                    key={s}
                    name={s}
                    onAccept={() => void knowledge.acceptSuggestion(block.id, s)}
                    onDismiss={() => void knowledge.dismissSuggestion(block.id, s)}
                  />
                ))}
              </ul>
            </div>
          )}
          <TagCombobox block={block} knowledge={knowledge} />
        </section>

        {(knowledge.verseRefs[block.id]?.length ?? 0) > 0 && (
          <section aria-labelledby={`${titleId}-scripture`} className="flex flex-col gap-2 border-t border-[#1A1A1A] pt-4">
            <h3 id={`${titleId}-scripture`} className={`m-0 ${label}`}>
              Scripture
            </h3>
            <VerseList
              refs={knowledge.verseRefs[block.id] ?? []}
              translation={knowledge.translation}
              accent={CHROME_TONE.accent}
              fg={CHROME_TONE.fg}
            />
          </section>
        )}

        <PrayerSection block={block} knowledge={knowledge} titleId={titleId} />

        <section aria-labelledby={`${titleId}-links`} className="flex flex-col gap-3 border-t border-[#1A1A1A] pt-4">
          <h3 id={`${titleId}-links`} className={`m-0 ${label}`}>
            Links
          </h3>
          {links.length > 0 ? (
            <ul aria-label="Links from this paragraph" className="m-0 flex list-none flex-col gap-1.5 p-0">
              {links.map((l) => {
                const target = l.to_block_id ? knowledge.blocks.find((b) => b.id === l.to_block_id) : undefined;
                const name = l.to_note_id
                  ? (knowledge.linkTitles[l.to_note_id] ?? "Note")
                  : target
                    ? target.text.slice(0, 60) || "Paragraph"
                    : "Paragraph in another note";
                const href = l.to_note_id
                  ? `/note/?id=${encodeURIComponent(l.to_note_id)}`
                  : target
                    ? `/note/?id=${encodeURIComponent(target.note_id)}&view=text`
                    : null;
                return (
                  <li key={l.id} className="flex items-center gap-1 rounded-[10px] border border-[#1C1C1C] bg-[#0D0D0D] pl-3">
                    <span className="shrink-0 text-[#C4B5FD]">
                      <LinkIcon size={16} />
                    </span>
                    {href ? (
                      <Link href={href} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 pl-1 text-sm">
                        <span className="min-w-0 flex-1 truncate">{name}</span>
                        <span className="text-xs text-[#9A9A9A]">Open</span>
                      </Link>
                    ) : (
                      <span className="flex min-h-11 min-w-0 flex-1 items-center pl-1 text-sm">
                        <span className="truncate">{name}</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => void knowledge.removeLink(l.id)}
                      aria-label={`Remove link to ${name}`}
                      className="flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#9A9A9A] hover:text-white"
                    >
                      <CloseIcon />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="m-0 text-xs text-[#9A9A9A]">Not linked to anything yet.</p>
          )}
          {suggestedLinks.length > 0 && (
            <div className="flex flex-col gap-1" data-testid="suggested-links-sheet">
              <span className="text-xs text-[#9A9A9A]">Suggested from your handwriting · never added without you</span>
              <LinkSuggestions
                titles={suggestedLinks}
                exists={(t) => titles.index.has(normTitle(t))}
                onAccept={(t) => void knowledge.acceptLinkSuggestion(block.id, t)}
                onDismiss={(t) => void knowledge.dismissLinkSuggestion(block.id, t)}
                accent="#A78BFA"
                fg="#D6D6D6"
              />
            </div>
          )}
          {unresolvedUnique.length > 0 && (
            <ul aria-label="Links to notes that do not exist yet" className="m-0 flex list-none flex-col gap-1.5 p-0">
              {unresolvedUnique.map((t) => (
                <li key={t} className="flex items-center gap-2 rounded-[10px] border border-dashed border-[#2A2A2A] bg-[#0D0D0D] pl-3">
                  <span className="shrink-0 text-[#6B6B6B]">
                    <LinkIcon size={16} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm text-[#BDBDBD]">{t}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void createQuickNote(getStore() as LinkStore, t).then(() => {
                        titles.refresh();
                        return knowledge.setText(block.id, block.text);
                      })
                    }
                    className="flex h-11 shrink-0 items-center px-3 text-sm font-medium text-accent"
                  >
                    Create note
                  </button>
                </li>
              ))}
            </ul>
          )}
          <NotePicker block={block} currentNoteId={noteId} knowledge={knowledge} />
        </section>
      </div>
    </div>
  );
}
