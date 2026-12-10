"use client";

import { HwTextarea } from "@/components/handwriting/HandwritingField";
import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import type { Note } from "@/lib/data";
import { formatWikilink, hasWikilinks, type WikiLink } from "@/lib/links/parse";
import { NoteMatchList } from "./NoteMatchList";
import { useNoteMatches, type MatchItem } from "./useNoteMatches";
import { WikiText } from "./WikiText";
import { isComposingKey } from "@/lib/ime";

/** The "[[query" that ends at the caret, if any: where it starts and what has been typed after it. */
export function pickerContext(value: string, caret: number): { start: number; query: string } | null {
  const before = value.slice(0, caret);
  const m = /\[\[([^[\]\n|]*)$/.exec(before);
  if (!m || before[m.index - 1] === "\\") return null;
  return { start: m.index, query: m[1] };
}

const TEXT = "font-serif text-[19px] leading-[30px] text-[color:var(--pi)]";

/**
 * One editable paragraph. Typing "[[" opens a note picker; a paragraph that holds [[links]] shows them as links
 * while it is not being edited (the textarea stays on top, invisible, so a tap or the pen still edits it).
 */
export function LinkedParagraph(props: {
  value: string;
  label: string;
  noteId: string;
  onChange(v: string): void;
  resolve(link: WikiLink): Note | null;
  /** Create a quick note with this title. Resolves null on failure. */
  onCreateNote(title: string): Promise<Note | null>;
}) {
  const { value } = props;
  const ref = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [focused, setFocused] = useState(false);
  const [ctx, setCtx] = useState<{ start: number; query: string } | null>(null);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const [padRight, setPadRight] = useState(0);
  const pendingCaret = useRef<number | null>(null);
  const lastQuery = useRef<string | null>(null);

  const overlay = hasWikilinks(value) && !focused;
  const open = focused && ctx !== null && ctx.start !== dismissed;
  const items = useNoteMatches(open ? ctx!.query : null, { excludeNoteId: props.noteId });
  const activeIndex = Math.min(active, Math.max(0, items.length - 1));

  // Grow with the text. While links are drawn the overlay sizes the paragraph and the textarea just covers it.
  const size = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    if (overlay) {
      el.style.height = "";
      return;
    }
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [overlay]);
  useLayoutEffect(() => {
    size();
    const el = ref.current;
    if (el) {
      const pr = parseFloat(getComputedStyle(el).paddingRight) || 0;
      setPadRight((p) => (p === pr ? p : pr));
      if (pendingCaret.current !== null) {
        const c = pendingCaret.current;
        pendingCaret.current = null;
        el.focus();
        el.setSelectionRange(c, c);
      }
    }
  }, [value, size, overlay]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(size);
    ro.observe(el);
    return () => ro.disconnect();
  }, [size]);

  // Keep the picker in view (above the soft keyboard on a tablet).
  useLayoutEffect(() => {
    if (open && items.length > 0) listRef.current?.scrollIntoView({ block: "nearest" });
  }, [open, items.length]);

  const sync = (el: HTMLTextAreaElement) => {
    const next = el.selectionStart === el.selectionEnd ? pickerContext(el.value, el.selectionStart) : null;
    if ((next?.query ?? null) !== lastQuery.current) {
      lastQuery.current = next?.query ?? null;
      setActive(0);
    }
    setCtx(next);
  };

  const choosing = useRef(false);
  const choose = async (item: MatchItem) => {
    const el = ref.current;
    if (!el || !ctx || choosing.current) return; // a second Enter or tap while the note is being created
    choosing.current = true;
    try {
      const { start } = ctx;
      let caret = el.selectionStart;
      let title: string;
      if (item.kind === "create") {
        const note = await props.onCreateNote(item.title);
        if (!note) return;
        title = note.title;
        caret = Math.max(caret, el.selectionStart);
      } else title = item.note.title;
      // Read the text now, not before the wait: whatever was typed meanwhile is kept.
      const base = ref.current?.value ?? el.value;
      const insert = formatWikilink(title);
      pendingCaret.current = start + insert.length;
      setCtx(null);
      props.onChange(base.slice(0, start) + insert + base.slice(Math.max(Math.min(caret, base.length), start)));
    } finally {
      choosing.current = false;
    }
  };

  return (
    <div className="relative">
      {overlay && (
        <WikiText
          text={value}
          resolve={props.resolve}
          onCreate={props.onCreateNote}
          className={`pointer-events-none relative z-[1] block w-full whitespace-pre-wrap break-words px-0 py-2 ${TEXT}`}
          style={{ paddingRight: padRight }}
        />
      )}
      <HwTextarea
        ref={ref}
        label={props.label}
        rows={1}
        value={value}
        aria-label={props.label}
        role={open ? "combobox" : undefined}
        aria-expanded={open ? items.length > 0 : undefined}
        aria-controls={open ? listId : undefined}
        aria-autocomplete={open ? "list" : undefined}
        aria-activedescendant={open && items.length > 0 ? `${listId}-${activeIndex}` : undefined}
        spellCheck
        wrapperClassName={overlay ? "absolute inset-0 block" : "relative block w-full"}
        onChange={(e) => {
          props.onChange(e.target.value);
          sync(e.target);
        }}
        onSelect={(e) => sync(e.currentTarget)}
        onFocus={(e) => {
          setFocused(true);
          sync(e.currentTarget);
        }}
        onBlur={() => {
          setFocused(false);
          setCtx(null);
          lastQuery.current = null;
        }}
        onKeyDown={(e) => {
          if (!open || isComposingKey(e)) return;
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            setDismissed(ctx!.start);
          } else if (items.length > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setActive((a) => (e.key === "ArrowDown" ? Math.min(items.length - 1, a + 1) : Math.max(0, a - 1)));
          } else if (items.length > 0 && (e.key === "Enter" || e.key === "Tab")) {
            e.preventDefault();
            void choose(items[activeIndex]);
          }
        }}
        className={`block w-full resize-none overflow-hidden rounded-lg bg-transparent px-0 py-2 outline-offset-2 focus-visible:outline-2 focus-visible:outline-[color:var(--pa)] ${TEXT} ${overlay ? "h-full" : ""}`}
        style={overlay ? { color: "transparent", caretColor: "transparent" } : undefined}
      />
      {open && items.length > 0 && (
        <div ref={listRef} className="absolute inset-x-0 top-full z-30 mt-1" data-testid="link-picker">
          <NoteMatchList id={listId} items={items} active={activeIndex} onPick={(m) => void choose(m)} onHover={setActive} label="Link to a note" />
        </div>
      )}
    </div>
  );
}
