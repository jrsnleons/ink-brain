"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Note } from "@/lib/data";
import { segmentText, type WikiLink } from "@/lib/links/parse";
import { LinkPreviewCard, noteHrefFor, type PreviewTarget } from "./LinkPreview";

const LONG_PRESS_MS = 450;
const HOVER_MS = 380;

export interface WikiTextProps {
  text: string;
  resolve(link: WikiLink): Note | null;
  /** Create a note for an unresolved link; the caller refreshes its title index and links the block. */
  onCreate(title: string): Promise<Note | null>;
  className?: string;
  style?: CSSProperties;
  /** Accent colour of links (defaults to the paper accent variable). */
  accent?: string;
  /** Extra decoration for plain text runs and links (used by the backlinks list to highlight a link). */
  renderLink?(link: WikiLink, note: Note | null, node: ReactNode): ReactNode;
}

/**
 * Draws paragraph text with its [[links]]: accent-coloured when the note exists (tap opens it, long press or hover
 * previews it), dashed when it does not (tap offers "Create note"). Meant to sit over a transparent textarea.
 */
export function WikiText(props: WikiTextProps) {
  const router = useRouter();
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const timers = useRef<{ open?: ReturnType<typeof setTimeout>; close?: ReturnType<typeof setTimeout>; press?: ReturnType<typeof setTimeout> }>({});
  const suppressClick = useRef(false);
  const accent = props.accent ?? "var(--pa)";

  const clearTimers = useCallback(() => {
    clearTimeout(timers.current.open);
    clearTimeout(timers.current.close);
    clearTimeout(timers.current.press);
  }, []);
  useEffect(() => clearTimers, [clearTimers]);

  const closePreview = useCallback(() => {
    clearTimers();
    setPreview(null);
  }, [clearTimers]);

  const show = (el: HTMLElement, link: WikiLink, note: Note | null) => {
    setPreview({ rect: el.getBoundingClientRect(), title: link.target, note });
  };

  const open = async (note: Note) => {
    closePreview();
    router.push(await noteHrefFor(note.id));
  };

  const renderOne = (link: WikiLink, key: number): ReactNode => {
    const note = props.resolve(link);
    const node = (
      <button
        key={key}
        type="button"
        data-testid="wikilink"
        data-resolved={note ? "true" : "false"}
        data-target={link.target}
        aria-label={note ? `Open note ${note.title || "Untitled"}` : `${link.target} is not a note yet. Create it`}
        title={note ? undefined : "Not a note yet. Tap to create it"}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          suppressClick.current = false;
          if (e.pointerType === "mouse") return;
          const el = e.currentTarget;
          clearTimeout(timers.current.press);
          timers.current.press = setTimeout(() => {
            suppressClick.current = true;
            show(el, link, note);
          }, LONG_PRESS_MS);
        }}
        onPointerUp={() => clearTimeout(timers.current.press)}
        onPointerCancel={() => clearTimeout(timers.current.press)}
        onPointerMove={(e) => {
          // A drag (scrolling) is not a press.
          if (e.pointerType !== "mouse" && (Math.abs(e.movementX) > 3 || Math.abs(e.movementY) > 3)) clearTimeout(timers.current.press);
        }}
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse" || !note) return;
          const el = e.currentTarget;
          clearTimeout(timers.current.close);
          clearTimeout(timers.current.open);
          timers.current.open = setTimeout(() => show(el, link, note), HOVER_MS);
        }}
        onPointerLeave={(e) => {
          clearTimeout(timers.current.press);
          if (e.pointerType !== "mouse") return;
          clearTimeout(timers.current.open);
          timers.current.close = setTimeout(() => setPreview((p) => (p && p.note ? null : p)), 250);
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (suppressClick.current) {
            suppressClick.current = false;
            e.preventDefault();
            return;
          }
          if (note) void open(note);
          else show(e.currentTarget, link, null);
        }}
        className="pointer-events-auto m-0 cursor-pointer appearance-none border-0 bg-transparent p-0 text-inherit [font:inherit] [letter-spacing:inherit] focus-visible:outline-2 focus-visible:outline-offset-1"
        style={{
          color: accent,
          textDecoration: "underline",
          textDecorationStyle: note ? "solid" : "dashed",
          textDecorationThickness: "1.5px",
          textUnderlineOffset: "4px",
          opacity: note ? 1 : 0.85,
          outlineColor: accent,
          // Long text wraps inside the link like the text around it.
          textAlign: "inherit",
          whiteSpace: "inherit",
        }}
      >
        {link.display}
      </button>
    );
    return props.renderLink ? props.renderLink(link, note, node) : node;
  };

  return (
    <>
      <div data-testid="wiki-text" className={props.className} style={props.style}>
        {segmentText(props.text).map((s, i) => (s.type === "text" ? s.text : renderOne(s.link, i)))}
        {/* A trailing newline would collapse; keep the last empty line's height. */}
        {props.text.endsWith("\n") ? "​" : null}
      </div>
      {preview && (
        <LinkPreviewCard
          target={preview}
          onClose={closePreview}
          onOpen={(n) => void open(n)}
          onHover={(over) => {
            clearTimeout(timers.current.close);
            if (!over) timers.current.close = setTimeout(() => setPreview((p) => (p && p.note ? null : p)), 250);
          }}
          onCreate={async (title) => {
            await props.onCreate(title);
            closePreview();
          }}
        />
      )}
    </>
  );
}
