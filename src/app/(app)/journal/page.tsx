"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PageTitle } from "@/components/shell/Placeholder";
import { PlusIcon } from "@/components/shell/icons";
import { useAuth } from "@/lib/auth";
import { getKnowledgeStore, getStore, type Note } from "@/lib/data";
import { createJournalNote } from "@/lib/journalNote";
import { PAPERS } from "@/lib/paper";

type Entry = { note: Note; excerpt: string; length: string };

function dateLabel(iso: string): { day: string; month: string; weekday: string } {
  const d = new Date(iso);
  return {
    day: String(d.getDate()),
    month: d.toLocaleDateString("en-US", { month: "short" }),
    weekday: d.toLocaleDateString("en-US", { weekday: "long" }),
  };
}

/** "Long entry · ~120 words", or "Written · not converted yet" when there is no text to count. */
function lengthLabel(texts: string[], hasInk: boolean): string {
  const words = texts.reduce((n, t) => n + (t.trim() ? t.trim().split(/\s+/).length : 0), 0);
  if (words > 0) return `Long entry · ~${words} ${words === 1 ? "word" : "words"}`;
  return hasInk ? "Written · not converted yet" : "Nothing written yet";
}

export default function JournalPage() {
  const { status } = useAuth();
  const router = useRouter();
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === "loading" || status === "signed-out") return;
    let cancelled = false;
    (async () => {
      try {
        const store = getStore();
        const notes = (await store.listNotes())
          .filter((n) => n.type === "journal")
          .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
        const k = getKnowledgeStore();
        const list = await Promise.all(
          notes.map(async (note): Promise<Entry> => {
            const [blocks, pages] = await Promise.all([k.listBlocks(note.id).catch(() => []), store.listPages(note.id).catch(() => [])]);
            const first = blocks.find((b) => b.text.trim());
            return { note, excerpt: first?.text.trim() ?? "", length: lengthLabel(blocks.map((b) => b.text), pages.some((p) => (p.strokes?.length ?? 0) > 0)) };
          }),
        );
        if (!cancelled) setEntries(list);
      } catch (err) {
        console.error(err);
        if (!cancelled) {
          setEntries([]);
          setError("Could not load your journal");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status]);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const note = await createJournalNote(true);
      router.push(`/note/?id=${encodeURIComponent(note.id)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the entry.");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-end gap-4">
        <div className="flex flex-1 flex-col gap-1">
          <PageTitle>Journal</PageTitle>
          <span className="text-[13px] text-text-muted">Long entries, newest first.</span>
        </div>
        <button
          type="button"
          onClick={create}
          disabled={busy}
          aria-label="New journal entry"
          className="flex size-11 shrink-0 items-center justify-center gap-2 rounded-full bg-accent text-on-accent disabled:opacity-60 @wide:h-11 @wide:w-auto @wide:rounded-xl @wide:px-4 @wide:text-sm @wide:font-semibold"
        >
          <PlusIcon size={18} />
          <span className="hidden @wide:inline">{busy ? "Creating…" : "New journal entry"}</span>
        </button>
      </header>

      {error && (
        <p role="alert" className="rounded-[10px] border border-[#5A2A2A] bg-[#1A0D0D] px-3 py-2 text-[13px] text-[#F5A3A3]">
          {error}
        </p>
      )}

      {entries === null ? (
        <p role="status" className="text-sm text-text-muted">
          Loading…
        </p>
      ) : entries.length === 0 ? (
        <section className="flex min-h-[200px] flex-col items-center justify-center gap-3 rounded-[18px] border border-border-soft bg-surface px-6 py-10 text-center">
          <h2 className="m-0 font-serif text-[19px] font-semibold">No journal entries yet</h2>
          <p className="m-0 max-w-sm text-sm text-text-muted">
            Start with “Dear God,” and keep writing. The page grows as you reach the bottom, like one long scroll of paper.
          </p>
          <button
            type="button"
            onClick={create}
            disabled={busy}
            className="mt-1 flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-60"
          >
            <PlusIcon size={16} />
            New journal entry
          </button>
        </section>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0" aria-label="Journal entries">
          {entries.map(({ note, excerpt, length }) => {
            const d = dateLabel(note.created_at);
            const paper = PAPERS[note.paper];
            return (
              <li key={note.id}>
                <Link
                  href={`/note/?id=${encodeURIComponent(note.id)}`}
                  className="flex min-h-[72px] items-stretch gap-3.5 rounded-[14px] border border-[#1F1F1F] bg-[#0A0A0A] p-3 hover:bg-[#0D0D0D] @wide:gap-4 @wide:px-4"
                >
                  <span
                    aria-hidden="true"
                    className="flex w-12 shrink-0 flex-col items-center justify-center rounded-[10px] py-1.5"
                    style={{ background: paper.page, color: paper.ink }}
                  >
                    <span className="font-serif text-xl font-semibold leading-none">{d.day}</span>
                    <span className="text-[11px] uppercase tracking-wide opacity-70">{d.month}</span>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col justify-center gap-1">
                    <span className="truncate text-[15px] font-medium">{note.title.trim() || "Untitled"}</span>
                    {excerpt ? (
                      <span className="line-clamp-2 font-serif text-[15px] leading-[22px] text-[#BDBDBD]">{excerpt}</span>
                    ) : (
                      <span className="text-[13px] text-text-muted">Handwriting only. Convert it to text to see a preview.</span>
                    )}
                  </span>
                  <span className="flex shrink-0 flex-col items-end justify-center gap-0.5 text-xs text-text-muted">
                    <span className="hidden sm:inline">{d.weekday}</span>
                    <span>{length}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
