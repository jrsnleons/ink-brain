"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { VerseOfTheDay } from "@/components/bible/VerseOfTheDay";
import { DevoHomeCard } from "@/components/devo/DevoHomeCard";
import { PageTitle } from "@/components/shell/Placeholder";
import { HomeSearchBox } from "@/components/search/HomeSearchBox";
import { PlusIcon, SettingsIcon } from "@/components/shell/icons";
import { useAuth } from "@/lib/auth";
import {
  getKnowledgeStore,
  getPrayerStore,
  getStore,
  type BibleTranslation,
  type Note,
  type NoteType,
  type Prayer,
} from "@/lib/data";
import { createJournalNote } from "@/lib/journalNote";
import { staggerProps } from "@/lib/motion";
import { PAPERS } from "@/lib/paper";
import { categoryColor, shortDate, yearsAgo } from "@/lib/prayers";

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
  devotional: "Devotional",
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

const WEEK_MS = 7 * 86_400_000;
const SPAN: Record<number, string> = { 2: "@wide:col-span-2", 3: "@wide:col-span-3", 4: "@wide:col-span-4", 6: "@wide:col-span-6" };

type Resume = { note: Note; excerpt: string; pages: number };
type Extras = {
  prayers: Prayer[];
  translation: BibleTranslation | null;
  resume: Resume | null;
  onThisDay: { note: Note; excerpt: string }[];
};

/** Prayers, Bible translation, "Continue journal" and "On this day" for the home screen. */
function useExtras(): Extras {
  const { status } = useAuth();
  const [extras, setExtras] = useState<Extras>({ prayers: [], translation: null, resume: null, onThisDay: [] });
  useEffect(() => {
    if (status === "loading" || status === "signed-out") return;
    let cancelled = false;
    (async () => {
      const p = getPrayerStore();
      const k = getKnowledgeStore();
      const store = getStore();
      const excerptOf = async (id: string, last: boolean) => {
        const blocks = await k.listBlocks(id).catch(() => []);
        const withText = blocks.filter((b) => b.text.trim());
        const b = last ? withText[withText.length - 1] : withText[0];
        return b?.text.trim() ?? "";
      };
      const [prayers, translation, notes, past] = await Promise.all([
        p.listPrayers({ status: "open" }).catch((): Prayer[] => []),
        p.getBibleTranslation().catch((): BibleTranslation => "NKJV"),
        store.listNotes().catch((): Note[] => []),
        p.onThisDay(new Date()).catch((): Note[] => []),
      ]);
      const journal = notes.filter((n) => n.type === "journal").sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))[0];
      let resume: Resume | null = null;
      if (journal && Date.now() - new Date(journal.updated_at).getTime() < WEEK_MS) {
        const [excerpt, pages] = await Promise.all([excerptOf(journal.id, true), store.listPages(journal.id).catch(() => [])]);
        resume = { note: journal, excerpt, pages: Math.max(1, pages.length) };
      }
      const onThisDay = await Promise.all(past.slice(0, 3).map(async (note) => ({ note, excerpt: await excerptOf(note.id, false) })));
      if (!cancelled) setExtras({ prayers, translation, resume, onThisDay });
    })().catch((err) => console.error(err));
    return () => {
      cancelled = true;
    };
  }, [status]);
  return extras;
}

export default function Home() {
  const snap = useSyncExternalStore(noopSubscribe, nowSnapshot, () => "|Welcome");
  const [date, greeting] = snap.split("|");
  const notes = useRecentNotes();
  const hasNotes = notes !== null && notes.length > 0;
  const router = useRouter();
  const { prayers, translation, resume, onThisDay } = useExtras();
  const newest = prayers.slice(0, 3);

  async function journalAboutVerse() {
    try {
      const note = await createJournalNote(true);
      router.push(`/note/?id=${encodeURIComponent(note.id)}`);
    } catch (err) {
      console.error(err);
    }
  }

  const otd = onThisDay.length > 0;
  const vSpan = resume ? (otd ? 3 : 6) : 4;
  const oSpan = resume ? 3 : 6;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-end gap-4">
        <div className="flex flex-1 flex-col gap-1">
          <span className="min-h-[19px] text-[13px] text-text-muted">{date}</span>
          <PageTitle>{greeting}</PageTitle>
        </div>
        <HomeSearchBox
          className="hidden h-11 w-80 items-center gap-2.5 rounded-xl border border-border-soft bg-surface-2 px-3.5 text-sm text-text-muted @wide:flex"
          placeholder="Search handwriting, verses, videos…"
        />
        <Link
          href="/settings/"
          aria-label="Settings"
          className="flex size-11 items-center justify-center rounded-full border border-border-soft text-[#BDBDBD] @wide:hidden"
        >
          <SettingsIcon />
        </Link>
      </header>

      <HomeSearchBox
        className="flex h-11 items-center gap-2.5 rounded-xl border border-border-soft bg-surface-2 px-3.5 text-sm text-text-muted @wide:hidden"
        placeholder="Search your notes…"
      />

      <DevoHomeCard />

      {notes !== null && notes.length === 0 && (
      <section
        aria-labelledby="empty-title"
        className="m-rise-in flex min-h-[200px] flex-col items-center justify-center gap-3 rounded-[18px] border border-border-soft bg-surface px-6 py-10 text-center"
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

      <div className="grid gap-[18px] @wide:grid-cols-6">
        {resume && (
          <Link
            href={`/note/?id=${encodeURIComponent(resume.note.id)}`}
            data-testid="continue-journal"
            className={`m-rise-in order-1 flex min-h-[200px] flex-col gap-2 rounded-[18px] p-[18px] @wide:px-6 ${SPAN[4]}`}
            style={{
              backgroundColor: PAPERS[resume.note.paper].page,
              backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 39px, ${PAPERS[resume.note.paper].rule} 39px 40px)`,
              color: PAPERS[resume.note.paper].ink,
            }}
          >
            <span className="text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: PAPERS[resume.note.paper].accent }}>
              Continue your journal · page {resume.pages}
            </span>
            <span className="font-serif text-[19px] leading-[40px] @wide:text-[21px]">
              {resume.excerpt ? `…${resume.excerpt.length > 140 ? resume.excerpt.slice(-140) : resume.excerpt}` : "Pick up where you left off."}
            </span>
            <span className="mt-auto flex flex-wrap items-center gap-2 text-[13px]" style={{ opacity: 0.75 }}>
              {resume.note.title.trim() || "Untitled"} · {resume.pages} {resume.pages === 1 ? "page" : "pages"}
            </span>
          </Link>
        )}
        <section
          aria-labelledby="prayers-title"
          style={{ animationDelay: "40ms" }}
          className={`m-rise-in order-2 flex flex-col gap-3 rounded-[18px] border border-border-soft bg-surface p-[18px] ${SPAN[2]}`}
          data-testid="home-prayers"
        >
          <div className="flex items-center justify-between">
            <h2 id="prayers-title" className={sectionTitle}>
              Prayer requests
            </h2>
            <Link href="/prayers/" className="flex min-h-11 items-center text-[13px] text-[#C4B5FD]">
              {prayers.length} open · See all
            </Link>
          </div>
          {newest.length === 0 ? (
            <p className="text-sm text-text-muted">No prayer requests yet.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {newest.map((r, i) => (
                <li key={r.id} {...staggerProps(i)}>
                  <Link href="/prayers/" className="flex min-h-11 items-start gap-2.5 py-1.5">
                    <span
                      aria-hidden="true"
                      className="mt-1 size-5 shrink-0 rounded-md border-[1.5px] border-[#6A6A6A]"
                    />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="line-clamp-2 text-sm leading-5">{r.text}</span>
                      <span className="text-xs text-text-muted">
                        {r.category ? (
                          <span style={{ color: categoryColor(r.category) }}>{r.category} · </span>
                        ) : null}
                        Since {shortDate(r.created_at)} · prayed {r.prayed_count}×
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <div className={`order-3 ${SPAN[vSpan]}`}>
          {translation ? (
            <VerseOfTheDay translation={translation} onJournal={() => void journalAboutVerse()} />
          ) : (
            <div className="m-skeleton min-h-[150px] rounded-[18px] border border-[#1F1F1F] bg-[#0A0A0A]" aria-busy="true" />
          )}
        </div>
        {otd && (
          <section
            aria-labelledby="otd-title"
            data-testid="on-this-day"
            className={`order-4 flex flex-col gap-2.5 rounded-[18px] border border-border-soft bg-surface p-[18px] ${SPAN[oSpan]}`}
          >
            <h2 id="otd-title" className="m-0 text-xs font-semibold uppercase tracking-[0.08em] text-[#F2C46B]">
              On this day
            </h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {onThisDay.map(({ note, excerpt }, i) => (
                <li key={note.id} {...staggerProps(i)}>
                  <Link
                    href={`/note/?id=${encodeURIComponent(note.id)}`}
                    className="flex min-h-11 flex-col gap-1 rounded-[10px] px-1 py-1 hover:bg-surface-2"
                  >
                    {excerpt && (
                      <span
                        className="line-clamp-2 block rounded-[10px] px-3.5 py-2.5 font-serif text-[16px] leading-6"
                        style={{ background: PAPERS[note.paper].page, color: PAPERS[note.paper].ink }}
                      >
                        {excerpt}
                      </span>
                    )}
                    <span className="flex items-center gap-2 text-[13px]">
                      <span className="min-w-0 flex-1 truncate font-medium">{note.title.trim() || "Untitled"}</span>
                      <span className="shrink-0 text-text-muted">{yearsAgo(note.created_at)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {hasNotes && (
        <section className="flex flex-col gap-1.5" aria-labelledby="recent-title">
          <h2 id="recent-title" className={`${sectionTitle} mb-1.5`}>
            Recent
          </h2>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {notes.map((n, i) => (
              <li key={n.id} {...staggerProps(i)}>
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
