"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { TYPE_COLOR, TYPE_LABEL } from "@/components/search/format";
import { getKnowledgeStore, type Note } from "@/lib/data";

/** Where to open a note: its text view when it has converted paragraphs, else the ink. */
export async function noteHrefFor(noteId: string): Promise<string> {
  const id = encodeURIComponent(noteId);
  try {
    const blocks = await getKnowledgeStore().listBlocks(noteId);
    if (blocks.some((b) => b.text.trim())) return `/note/?id=${id}&view=text`;
  } catch {
    /* fall through to the ink view */
  }
  return `/note/?id=${id}`;
}

const W = 320;

export type PreviewTarget = { rect: DOMRect; title: string; note: Note | null };

/**
 * Hover or long-press card for a [[link]]. A resolved link shows the note's title, type and first paragraphs
 * with an Open button; an unresolved one offers to create the note.
 */
export function LinkPreviewCard(props: {
  target: PreviewTarget;
  onClose(): void;
  onOpen(note: Note): void;
  onCreate(title: string): Promise<void>;
  /** Pointer is over the card (hover previews stay open while it is). */
  onHover?(over: boolean): void;
}) {
  const { target, onClose } = props;
  const ref = useRef<HTMLDivElement>(null);
  const [texts, setTexts] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: -9999, top: 0 });
  const noteId = target.note?.id;

  useEffect(() => {
    if (!noteId) return;
    let cancelled = false;
    getKnowledgeStore()
      .listBlocks(noteId)
      .then((list) => !cancelled && setTexts(list.map((b) => b.text.trim()).filter(Boolean).slice(0, 3)))
      .catch(() => !cancelled && setTexts([]));
    return () => {
      cancelled = true;
    };
  }, [noteId]);

  // Below the link, or above it when there is no room; always inside the screen.
  useLayoutEffect(() => {
    const h = ref.current?.offsetHeight ?? 180;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.max(8, Math.min(target.rect.left, vw - W - 8));
    const below = target.rect.bottom + 8;
    const top = below + h + 8 <= vh ? below : Math.max(8, target.rect.top - h - 8);
    setPos({ left, top });
  }, [target.rect, texts]);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", onClose, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [onClose]);

  const note = target.note;
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={note ? `Preview of ${note.title || "Untitled"}` : `Create note ${target.title}`}
      data-testid="link-preview"
      onPointerEnter={() => props.onHover?.(true)}
      onPointerLeave={() => props.onHover?.(false)}
      className="fixed z-[70] flex max-h-[260px] flex-col gap-2 overflow-hidden rounded-2xl border border-[#262626] bg-[#0A0A0A] p-3.5 text-[#EDEDED] shadow-[0_12px_40px_rgba(0,0,0,0.85)]"
      style={{ width: W, maxWidth: "calc(100vw - 16px)", left: pos.left, top: pos.top }}
    >
      {note ? (
        <>
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: TYPE_COLOR[note.type] }} />
            <h3 className="m-0 min-w-0 flex-1 truncate font-serif text-base font-semibold">{note.title.trim() || "Untitled"}</h3>
            <span className="shrink-0 text-xs text-[#9A9A9A]">{TYPE_LABEL[note.type]}</span>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden text-[13px] leading-[19px] text-[#C9C9C9]" data-testid="link-preview-body">
            {texts === null ? (
              <span className="text-[#9A9A9A]">Loading…</span>
            ) : texts.length === 0 ? (
              <span className="italic text-[#9A9A9A]">Not converted yet</span>
            ) : (
              texts.map((t, i) => (
                <p key={i} className="m-0 mb-1.5 line-clamp-3">
                  {t}
                </p>
              ))
            )}
          </div>
          <button
            type="button"
            onClick={() => props.onOpen(note)}
            className="flex h-11 shrink-0 items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent"
          >
            Open
          </button>
        </>
      ) : (
        <>
          <h3 className="m-0 font-serif text-base font-semibold">“{target.title}”</h3>
          <p className="m-0 text-[13px] text-[#9A9A9A]">There is no note with this title yet.</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              props.onCreate(target.title).finally(() => setBusy(false));
            }}
            className="flex h-11 shrink-0 items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent disabled:opacity-60"
          >
            {busy ? "Creating…" : "Create note"}
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}
