"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { PageTitle } from "@/components/shell/Placeholder";
import { PlusIcon, SearchIcon, SettingsIcon } from "@/components/shell/icons";
import { useAuth } from "@/lib/auth";
import { getStore, type Note, type NoteType } from "@/lib/data";
import { PAPERS } from "@/lib/paper";

const noopSubscribe = () => () => {};

/** "Saturday, December 6|Good evening". Empty on the server so the static HTML never shows a stale date. */
function nowSnapshot(): string {
  const d = new Date();
  const h = d.getHours();
  const greeting = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  const date = d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  return `${date}|${greeting}`;
}

const TYPE_LABEL: Record<NoteType, string> = {
  quick: "Quick note",
  journal: "Journal",
  freeform: "Freeform",
  video: "Watch & write",
  webclip: "Web clip",
};

/** "Today", "Yesterday", "3 days ago", else "Nov 30". */
function relativeTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return `${diff} days ago`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}

function useRecentNotes(): Note[] | null {
  const { status } = useAuth();
  const [notes, setNotes] = useState<Note[] | null>(null);
  useEffect(() => {
    if (status === "loading" || status === "signed-out") return;
    let cancelled = false;
    getStore()
      .listNotes({ limit: 20 })
      .then((list) => {
        if (!cancelled) setNotes(list);
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) setNotes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [status]);
  return notes;
}

const sectionTitle = "m-0 font-serif text-[19px] font-semibold";

export default function Home() {
  const snap = useSyncExternalStore(noopSubscribe, nowSnapshot, () => "|Welcome");
  const [date, greeting] = snap.split("|");
  const notes = useRecentNotes();
  const hasNotes = notes !== null && notes.length > 0;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-end gap-4">
        <div className="flex flex-1 flex-col gap-1">
          <span className="min-h-[19px] text-[13px] text-text-muted">{date}</span>
          <PageTitle>{greeting}</PageTitle>
        </div>
        <Link
          href="/search/"
          className="hidden h-11 w-80 items-center gap-2.5 rounded-xl border border-border-soft bg-surface-2 px-3.5 text-sm text-text-muted md:flex"
        >
          <SearchIcon size={16} strokeWidth={2} />
          Search handwriting, verses, videos…
        </Link>
        <Link
          href="/settings/"
          aria-label="Settings"
          className="flex size-11 items-center justify-center rounded-full border border-border-soft text-[#BDBDBD] md:hidden"
        >
          <SettingsIcon />
        </Link>
      </header>

      <Link
        href="/search/"
        className="flex h-11 items-center gap-2.5 rounded-xl border border-border-soft bg-surface-2 px-3.5 text-sm text-text-muted md:hidden"
      >
        <SearchIcon size={16} strokeWidth={2} />
        Search your notes…
      </Link>

      {notes !== null && notes.length === 0 && (
      <section
        aria-labelledby="empty-title"
        className="flex min-h-[200px] flex-col items-center justify-center gap-3 rounded-[18px] border border-border-soft bg-surface px-6 py-10 text-center"
      >
        <h2 id="empty-title" className={sectionTitle}>
          No notes yet
        </h2>
        <p className="max-w-sm text-sm text-text-muted">
          Start with a quick note, a journal entry or a freeform canvas. Everything you write will show up here.
        </p>
        <Link
          href="/new/"
          className="mt-1 flex h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent"
        >
          <PlusIcon size={16} />
          New note
        </Link>
      </section>
      )}

      <div className="grid gap-[18px] md:grid-cols-2">
        <section className="flex flex-col gap-3 rounded-[18px] border border-border-soft bg-surface p-[18px]">
          <div className="flex items-center justify-between">
            <h2 className={sectionTitle}>Prayer requests</h2>
            <Link href="/prayers/" className="flex min-h-11 items-center text-[13px] text-[#C4B5FD]">
              See all
            </Link>
          </div>
          <p className="text-sm text-text-muted">No prayer requests yet.</p>
        </section>
        <section className="flex flex-col gap-2.5 rounded-[18px] border border-border-soft bg-surface p-[18px]">
          <h2 className="m-0 text-xs font-semibold uppercase tracking-[0.08em] text-accent">Verse of the day</h2>
          <p className="text-sm text-text-muted">Verses from bolls.life arrive in phase 3.</p>
        </section>
      </div>

      {hasNotes && (
        <section className="flex flex-col gap-1.5" aria-labelledby="recent-title">
          <h2 id="recent-title" className={`${sectionTitle} mb-1.5`}>
            Recent
          </h2>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {notes.map((n) => (
              <li key={n.id}>
                <Link
                  href={`/note/?id=${encodeURIComponent(n.id)}`}
                  className="flex min-h-11 items-center gap-3.5 rounded-xl border border-border bg-surface px-3.5 hover:bg-surface-2"
                >
                  <span
                    aria-hidden="true"
                    title={`${PAPERS[n.paper].label} paper`}
                    className="size-4 shrink-0 rounded-[5px] shadow-[inset_0_0_0_1px_#3A3A3A]"
                    style={{ background: PAPERS[n.paper].page }}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{n.title.trim() || "Untitled"}</span>
                  <span className="hidden shrink-0 text-[13px] text-text-muted sm:inline">{TYPE_LABEL[n.type]}</span>
                  <span className="w-[84px] shrink-0 text-right text-[13px] text-text-muted">{relativeTime(n.updated_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
