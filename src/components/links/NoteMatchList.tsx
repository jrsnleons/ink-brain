"use client";

import type { ReactNode } from "react";
import { PlusSmallIcon } from "@/components/note/noteIcons";
import { TYPE_COLOR, TYPE_LABEL } from "@/components/search/format";
import { matchKey, type MatchItem } from "./useNoteMatches";

/** The suggestion rows shared by the inline [[ picker and the block sheet's "Link to a note" picker. 44px rows. */
export function NoteMatchList(props: {
  id: string;
  items: MatchItem[];
  active: number;
  label?: string;
  onPick(item: MatchItem): void;
  onHover?(index: number): void;
  empty?: ReactNode;
  className?: string;
}) {
  const { id, items, active } = props;
  if (items.length === 0) {
    return props.empty ? <div className={props.className}>{props.empty}</div> : null;
  }
  return (
    <ul
      id={id}
      role="listbox"
      aria-label={props.label ?? "Notes to link"}
      data-testid="note-match-list"
      className={`m-0 list-none overflow-hidden rounded-xl border border-[#262626] bg-[#0D0D0D] p-0 shadow-[0_8px_30px_rgba(0,0,0,0.8)] ${props.className ?? ""}`}
    >
      {items.map((m, i) => (
        <li
          key={matchKey(m)}
          id={`${id}-${i}`}
          role="option"
          aria-selected={i === active}
          data-testid={m.kind === "create" ? "note-match-create" : "note-match"}
          // Keep the text field focused: a press must not blur it before the pick lands.
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => props.onPick(m)}
          onMouseEnter={() => props.onHover?.(i)}
          className={`flex min-h-11 cursor-pointer items-center gap-2.5 px-3.5 text-sm ${
            i === active ? "bg-[#1C1C1C] text-white" : "text-[#D6D6D6]"
          }`}
        >
          {m.kind === "create" ? (
            <>
              <span className="shrink-0 text-[#A78BFA]">
                <PlusSmallIcon />
              </span>
              <span className="min-w-0 flex-1 truncate">Create note “{m.title}”</span>
            </>
          ) : (
            <>
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: TYPE_COLOR[m.note.type] }} />
              <span className="min-w-0 flex-1 truncate">{m.note.title.trim() || "Untitled"}</span>
              <span className="shrink-0 text-xs text-[#9A9A9A]">{TYPE_LABEL[m.note.type]}</span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
