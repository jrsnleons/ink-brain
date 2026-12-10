"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { GraphIcon, LinkIcon } from "@/components/note/noteIcons";
import { TYPE_COLOR } from "@/components/search/format";
import { useAuth } from "@/lib/auth";
import { getKnowledgeStore, getSearchStore, getStore, type Backlink, type Note } from "@/lib/data";
import { normTitle, parseWikilinks, segmentText } from "@/lib/links/parse";
import { findUnlinkedMentions, linkUnlinkedMention, type LinkStore, type UnlinkedMention } from "@/lib/links/service";
import { LocalGraph } from "./LocalGraph";

const blockHref = (noteId: string, blockId: string) => `/note/?id=${encodeURIComponent(noteId)}&view=text&block=${encodeURIComponent(blockId)}`;
const noteLink = (noteId: string) => `/note/?id=${encodeURIComponent(noteId)}&view=text`;

const chip = "flex min-h-11 items-center gap-2 rounded-xl px-3 text-left text-sm";

function Chevron({ open }: { open: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 transition-transform ${open ? "rotate-90" : ""}`}>
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

/** Paragraph text with links to this note marked; other links show as plain words. */
function Mentioned({ text, title }: { text: string; title: string }) {
  const want = normTitle(title);
  return (
    <>
      {segmentText(text).map((s, i) =>
        s.type === "text" ? (
          <Fragment key={i}>{s.text}</Fragment>
        ) : normTitle(s.link.target) === want || normTitle(s.link.full) === want ? (
          <mark key={i} data-testid="backlink-mark" className="rounded px-[3px] text-inherit" style={{ background: "#A78BFA55", color: "#E9E3FF" }}>
            {s.link.display}
          </mark>
        ) : (
          <Fragment key={i}>{s.link.display}</Fragment>
        ),
      )}
    </>
  );
}

function Highlight({ text, at }: { text: string; at: { start: number; end: number }[] }) {
  const parts: React.ReactNode[] = [];
  let pos = 0;
  at.forEach((m, i) => {
    parts.push(text.slice(pos, m.start));
    parts.push(
      <mark key={i} className="rounded px-[3px] text-inherit" style={{ background: "#8A6D1AAA" }}>
        {text.slice(m.start, m.end)}
      </mark>,
    );
    pos = m.end;
  });
  parts.push(text.slice(pos));
  return <>{parts.map((p, i) => <Fragment key={i}>{p}</Fragment>)}</>;
}

type Group<T> = { note_id: string; note_title: string; note_type: Note["type"]; rows: T[] };
function groupBy<T extends { note_id: string; note_title: string; note_type: Note["type"] }>(list: T[]): Group<T>[] {
  const map = new Map<string, Group<T>>();
  for (const r of list) {
    const g = map.get(r.note_id) ?? { note_id: r.note_id, note_title: r.note_title, note_type: r.note_type, rows: [] };
    g.rows.push(r);
    map.set(r.note_id, g);
  }
  return [...map.values()];
}

function GroupHeader({ g }: { g: Group<unknown> }) {
  return (
    <Link href={noteLink(g.note_id)} className="flex min-h-11 items-center gap-2 rounded-xl px-2 hover:bg-[#141414]">
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: TYPE_COLOR[g.note_type] }} />
      <span className="min-w-0 flex-1 truncate text-sm font-semibold" data-testid="backlink-note">
        {g.note_title.trim() || "Untitled"}
      </span>
    </Link>
  );
}

/**
 * "Linked mentions (n)" for a note: paragraphs in other notes that link to it, grouped by note. Tap one to open
 * that note at the paragraph. Also unlinked mentions (with a Link button), outgoing links and the local graph.
 * `bar` shows it as a collapsed bar for the ink view; `page` as a section at the end of the text view.
 */
export function Backlinks(props: { noteId: string; noteTitle: string; variant: "page" | "bar"; onLinked?(): void }) {
  const { noteId, noteTitle } = props;
  const { status: auth } = useAuth();
  const [backlinks, setBacklinks] = useState<Backlink[] | null>(null);
  const [open, setOpen] = useState<boolean | null>(null);
  const [unlinked, setUnlinked] = useState<UnlinkedMention[] | null>(null);
  const [outgoing, setOutgoing] = useState<{ resolved: { id: string; title: string }[]; unresolved: string[] } | null>(null);
  const [showGraph, setShowGraph] = useState(false);
  const [sub, setSub] = useState<{ unlinked: boolean; outgoing: boolean }>({ unlinked: false, outgoing: false });
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setBacklinks(await getKnowledgeStore().listBacklinks(noteId));
    } catch (err) {
      console.error("backlinks failed", err);
      setBacklinks([]);
    }
  }, [noteId]);

  useEffect(() => {
    if (auth === "loading") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once the store is ready
    void load();
  }, [auth, load]);

  const count = backlinks?.length ?? 0;
  const isOpen = open ?? (props.variant === "page" && count > 0);

  // Unlinked mentions and outgoing links are looked up once the section is open.
  useEffect(() => {
    if (!isOpen || auth === "loading") return;
    let cancelled = false;
    findUnlinkedMentions(getStore() as LinkStore, getSearchStore(), { id: noteId, title: noteTitle })
      .then((r) => !cancelled && setUnlinked(r))
      .catch(() => !cancelled && setUnlinked([]));
    (async () => {
      const store = getKnowledgeStore();
      const blocks = await store.listBlocks(noteId);
      const links = await store.listLinks(noteId);
      const ids = [...new Set(links.flatMap((l) => (l.to_note_id ? [l.to_note_id] : [])))];
      const notes = await Promise.all(ids.map((id) => getStore().getNote(id).catch(() => null)));
      const resolved = notes.flatMap((n) => (n ? [{ id: n.id, title: n.title.trim() || "Untitled" }] : []));
      const have = new Set(resolved.map((r) => normTitle(r.title)));
      const unresolved: string[] = [];
      for (const b of blocks) {
        for (const l of parseWikilinks(b.text)) {
          const key = normTitle(l.target);
          if (!have.has(key) && !unresolved.some((u) => normTitle(u) === key)) unresolved.push(l.target);
        }
      }
      if (!cancelled) setOutgoing({ resolved, unresolved });
    })().catch(() => !cancelled && setOutgoing({ resolved: [], unresolved: [] }));
    return () => {
      cancelled = true;
    };
  }, [isOpen, auth, noteId, noteTitle]);

  const groups = useMemo(() => groupBy(backlinks ?? []), [backlinks]);
  const unlinkedGroups = useMemo(() => groupBy(unlinked ?? []), [unlinked]);
  const outgoingCount = (outgoing?.resolved.length ?? 0) + (outgoing?.unresolved.length ?? 0);

  const linkIt = async (m: UnlinkedMention) => {
    setBusy(m.block.id);
    try {
      await linkUnlinkedMention(getStore() as LinkStore, m.block, { id: noteId, title: noteTitle });
      setUnlinked((u) => (u ?? []).filter((x) => x.block.id !== m.block.id));
      await load();
      props.onLinked?.();
    } catch (err) {
      console.error("link mention failed", err);
    } finally {
      setBusy(null);
    }
  };

  const subBtn = (key: "unlinked" | "outgoing", label: string, n: number | null) => (
    <button
      type="button"
      aria-expanded={sub[key]}
      onClick={() => setSub((s) => ({ ...s, [key]: !s[key] }))}
      className={`${chip} w-full text-[#D6D6D6] hover:bg-[#141414]`}
      data-testid={`${key}-toggle`}
    >
      <Chevron open={sub[key]} />
      <span className="flex-1">
        {label}
        {n !== null ? ` (${n})` : ""}
      </span>
    </button>
  );

  return (
    <section
      aria-label="Linked mentions"
      data-testid="backlinks"
      data-count={backlinks ? count : undefined}
      className={`flex flex-col gap-1 rounded-2xl border border-[#1C1C1C] bg-[#0A0A0A] p-1.5 text-[#EDEDED] ${props.variant === "bar" ? "mx-2 mb-2 mt-0" : ""}`}
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setOpen(!isOpen)}
          data-testid="backlinks-toggle"
          className={`${chip} min-w-0 flex-1 font-semibold hover:bg-[#141414]`}
        >
          <Chevron open={isOpen} />
          <LinkIcon size={15} />
          <span className="truncate">Linked mentions{backlinks ? ` (${count})` : ""}</span>
        </button>
        <button
          type="button"
          aria-pressed={showGraph}
          onClick={() => {
            setShowGraph((g) => !g);
            setOpen(true);
          }}
          data-testid="graph-toggle"
          className="flex h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-medium text-[#D6D6D6] hover:bg-[#141414] aria-pressed:bg-[#1C1C1C] aria-pressed:text-white"
        >
          <GraphIcon size={16} />
          Graph
        </button>
      </div>

      {isOpen && (
        <div className={`flex flex-col gap-1 px-1 pb-1 ${props.variant === "bar" ? "max-h-[48dvh] overflow-y-auto overscroll-contain" : ""}`}>
          {backlinks && count === 0 && <p className="m-0 px-3 pb-2 text-[13px] text-[#9A9A9A]">No other note links here yet. Type [[ in a paragraph to link a note.</p>}
          {groups.map((g) => (
            <div key={g.note_id} className="flex flex-col gap-0.5" data-testid="backlink-group">
              <GroupHeader g={g} />
              {g.rows.map((r) => (
                <Link
                  key={r.block.id}
                  href={blockHref(g.note_id, r.block.id)}
                  data-testid="backlink-row"
                  className="ml-4 block rounded-xl border border-[#1C1C1C] bg-[#0D0D0D] px-3 py-2.5 text-[13px] leading-[20px] text-[#D6D6D6] hover:bg-[#141414]"
                >
                  <span className="line-clamp-3 whitespace-pre-wrap">
                    <Mentioned text={r.block.text || "Empty paragraph"} title={noteTitle} />
                  </span>
                </Link>
              ))}
            </div>
          ))}

          {subBtn("unlinked", "Unlinked mentions", unlinked ? unlinked.length : null)}
          {sub.unlinked && (
            <div className="flex flex-col gap-0.5 pb-1" data-testid="unlinked-list">
              {unlinked && unlinked.length === 0 && <p className="m-0 px-3 text-[13px] text-[#9A9A9A]">No plain-text mentions of “{noteTitle.trim() || "Untitled"}”.</p>}
              {unlinkedGroups.map((g) => (
                <div key={g.note_id} className="flex flex-col gap-0.5">
                  <GroupHeader g={g} />
                  {g.rows.map((m) => (
                    <div key={m.block.id} data-testid="unlinked-row" className="ml-4 flex items-start gap-2 rounded-xl border border-[#1C1C1C] bg-[#0D0D0D] py-1.5 pl-3 pr-1.5 text-[13px] leading-[20px] text-[#D6D6D6]">
                      <Link href={blockHref(m.note_id, m.block.id)} className="line-clamp-3 min-w-0 flex-1 self-center whitespace-pre-wrap">
                        <Highlight text={m.block.text} at={m.mentions} />
                      </Link>
                      <button
                        type="button"
                        disabled={busy === m.block.id}
                        onClick={() => void linkIt(m)}
                        aria-label={`Link this mention of ${noteTitle}`}
                        className="flex h-11 shrink-0 items-center rounded-xl border border-[#2A2A2A] px-3.5 text-sm font-medium text-[#EDEDED] hover:bg-[#1C1C1C] disabled:opacity-50"
                      >
                        Link
                      </button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {subBtn("outgoing", "Outgoing links", outgoing ? outgoingCount : null)}
          {sub.outgoing && (
            <ul data-testid="outgoing-list" className="m-0 flex list-none flex-col gap-0.5 p-0 pb-1">
              {outgoing && outgoingCount === 0 && <li className="px-3 text-[13px] text-[#9A9A9A]">This note does not link to anything yet.</li>}
              {outgoing?.resolved.map((r) => (
                <li key={r.id}>
                  <Link href={noteLink(r.id)} className={`${chip} ml-4 text-[#D6D6D6] hover:bg-[#141414]`}>
                    <LinkIcon size={14} />
                    <span className="truncate">{r.title}</span>
                  </Link>
                </li>
              ))}
              {outgoing?.unresolved.map((t) => (
                <li key={t} className={`${chip} ml-4 text-[#9A9A9A]`}>
                  <LinkIcon size={14} />
                  <span className="truncate border-b border-dashed border-[#6B6B6B]">{t}</span>
                  <span className="ml-auto text-xs">Not a note yet</span>
                </li>
              ))}
            </ul>
          )}

          {showGraph && <LocalGraph noteId={noteId} className="px-1 pb-1 pt-1" />}
        </div>
      )}
    </section>
  );
}
