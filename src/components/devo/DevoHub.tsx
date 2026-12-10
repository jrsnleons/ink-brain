"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PageTitle } from "@/components/shell/Placeholder";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useAuth } from "@/lib/auth";
import { getDevotionalStore, getStore, type Devotional } from "@/lib/data";
import { fetchArchive, fetchDevotional } from "@/lib/devo/client";
import { DEVO_SITE, noteHref, startDevotional } from "@/lib/devo/start";
import type { ArchiveItem, DevoResponse } from "@/lib/devo/types";
import { actionProgress, longDate, monthKey, monthLabel, progressLabel, questionProgress, shortDay } from "@/lib/devo/writing";
import { PAPERS } from "@/lib/paper";

const sepia = PAPERS.sepia;
const card = "rounded-[18px] border border-border-soft bg-surface p-[18px]";
const sectionTitle = "m-0 font-serif text-[19px] font-semibold";

type Mine = { devo: Devotional; progress: string };

/** My devotionals with progress, newest first. */
function useMine(version: number): Mine[] | null {
  const { status } = useAuth();
  const [list, setList] = useState<Mine[] | null>(null);
  useEffect(() => {
    if (status === "loading" || status === "signed-out") return;
    let cancelled = false;
    (async () => {
      try {
        const store = getStore();
        const devos = await getDevotionalStore().listDevotionals(60);
        const withProgress = await Promise.all(
          devos.map(async (devo): Promise<Mine> => {
            const pages = await store.listPages(devo.note_id).catch(() => []);
            const strokes = devo.sections.map((s) => pages.find((p) => p.index === s.page_index)?.strokes ?? []);
            return { devo, progress: progressLabel(questionProgress(devo.sections, strokes), actionProgress(devo.application)) };
          }),
        );
        if (!cancelled) setList(withProgress);
      } catch (err) {
        console.error(err);
        if (!cancelled) setList([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, version]);
  return list;
}

function Spinner() {
  return <span aria-hidden="true" className="size-4 shrink-0 animate-spin rounded-full border-2 border-[#3A3A3A] border-t-accent" />;
}

export function DevoHub() {
  const router = useRouter();
  const { status } = useAuth();
  const [version, setVersion] = useState(0);
  const mine = useMine(version);

  // Today's devotional.
  const [today, setToday] = useState<DevoResponse | null>(null);
  const [todayErr, setTodayErr] = useState<string | null>(null);
  const [todayTry, setTodayTry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    fetchDevotional().then(
      (d) => !cancelled && setToday(d),
      (e: unknown) => !cancelled && setTodayErr(e instanceof Error ? e.message : "Couldn't load today's devotional."),
    );
    return () => {
      cancelled = true;
    };
  }, [todayTry]);

  const startedIds = useMemo(() => new Map((mine ?? []).map((m) => [m.devo.source_id ?? "", m.devo])), [mine]);
  const todayStarted = today ? startedIds.get(today.source_id) : undefined;

  const [busy, setBusy] = useState<string | null>(null);
  const [startErr, setStartErr] = useState<string | null>(null);

  const open = useCallback(
    async (key: string, load: () => Promise<DevoResponse>) => {
      if (busy) return;
      setBusy(key);
      setStartErr(null);
      try {
        const d = await load();
        const { noteId } = await startDevotional(d);
        router.push(noteHref(noteId));
      } catch (err) {
        console.error(err);
        setStartErr(err instanceof Error ? err.message : "Couldn't start the devotional.");
        setBusy(null);
      }
    },
    [busy, router],
  );

  // Archive.
  const thisMonth = useMemo(() => monthKey(new Date()), []);
  const [month, setMonth] = useState(thisMonth);
  const [entries, setEntries] = useState<ArchiveItem[] | null>(null);
  const [archiveErr, setArchiveErr] = useState<string | null>(null);
  const [archiveTry, setArchiveTry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    fetchArchive(month).then(
      (a) => !cancelled && setEntries([...a.entries].sort((x, y) => (x.date < y.date ? 1 : -1))),
      (e: unknown) => !cancelled && setArchiveErr(e instanceof Error ? e.message : "Couldn't load the archive."),
    );
    return () => {
      cancelled = true;
    };
  }, [month, archiveTry]);
  const changeMonth = (m: string) => {
    setMonth(m);
    setEntries(null);
    setArchiveErr(null);
  };
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => monthKey(new Date(), i)), []);
  const monthIdx = months.indexOf(month);

  const [toDelete, setToDelete] = useState<Devotional | null>(null);
  const deleteDevo = useCallback(async (d: Devotional) => {
    try {
      await getStore().deleteNote(d.note_id);
      setVersion((v) => v + 1);
    } catch (err) {
      console.error(err);
      setStartErr("Couldn't delete that devotional.");
    }
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-[900px] flex-col gap-6" data-testid="devo-hub">
      <header className="flex flex-col gap-1">
        <span className="text-[13px] text-text-muted">Read, answer in your own hand, pray</span>
        <PageTitle>Devotional</PageTitle>
      </header>

      {/* Today */}
      <section
        aria-labelledby="devo-today"
        data-testid="devo-today"
        className="flex min-h-[200px] flex-col gap-3 rounded-[18px] p-[22px] @wide:px-7"
        style={{
          backgroundColor: sepia.page,
          backgroundImage: `radial-gradient(${sepia.ink}30 1.4px, transparent 1.6px)`,
          backgroundSize: "32px 32px",
          color: sepia.ink,
        }}
      >
        <span className="text-xs font-semibold uppercase tracking-[0.12em]" style={{ color: sepia.accent }}>
          Today’s devotional
        </span>
        {today ? (
          <>
            <h2 id="devo-today" className="m-0 font-serif text-[32px] font-semibold leading-[1.1] @wide:text-[38px]" data-testid="today-title">
              {today.title}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-[14px]">
              <span className="rounded-full px-3 font-semibold leading-7" style={{ background: `${sepia.accent}26`, color: sepia.accent }}>
                {today.passage_ref}
              </span>
              {today.date && <span style={{ opacity: 0.75 }}>{longDate(today.date)}</span>}
            </div>
            {today.passage_error && (
              <p className="m-0 text-[13px]" style={{ opacity: 0.75 }}>
                The verses couldn’t be loaded just now; they’ll load when you open it.
              </p>
            )}
            <div className="mt-auto flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                data-testid="start-today"
                disabled={busy !== null}
                onClick={() => (todayStarted ? router.push(noteHref(todayStarted.note_id)) : void open("today", async () => today))}
                className="flex h-12 items-center justify-center gap-2 rounded-xl px-6 text-[15px] font-semibold disabled:opacity-60"
                style={{ background: sepia.accent, color: sepia.page }}
              >
                {busy === "today" && <Spinner />}
                {todayStarted ? "Continue today’s devotional" : "Start today’s devotional"}
              </button>
              {todayStarted && (
                <span className="text-[13px]" style={{ opacity: 0.75 }}>
                  {mine?.find((m) => m.devo.id === todayStarted.id)?.progress}
                </span>
              )}
            </div>
          </>
        ) : todayErr ? (
          <div className="flex flex-1 flex-col items-start justify-center gap-3" role="alert" data-testid="today-error">
            <h2 id="devo-today" className="m-0 font-serif text-[24px] font-semibold">
              Couldn’t load today’s devotional
            </h2>
            <p className="m-0 text-[14px]" style={{ opacity: 0.8 }}>
              {todayErr}
            </p>
            <button
              type="button"
              onClick={() => {
                setTodayErr(null);
                setTodayTry((n) => n + 1);
              }}
              className="flex h-11 items-center rounded-xl border px-4 text-sm font-semibold"
              style={{ borderColor: sepia.accent, color: sepia.accent }}
            >
              Try again
            </button>
          </div>
        ) : (
          <div className="flex flex-1 flex-col gap-3" role="status" aria-label="Loading today’s devotional">
            <h2 id="devo-today" className="sr-only">
              Today’s devotional
            </h2>
            <span className="h-9 w-2/3 animate-pulse rounded" style={{ background: sepia.rule }} />
            <span className="h-6 w-1/3 animate-pulse rounded" style={{ background: sepia.rule }} />
            <span className="mt-auto h-12 w-64 animate-pulse rounded-xl" style={{ background: sepia.rule }} />
          </div>
        )}
      </section>

      {startErr && (
        <p role="alert" className="m-0 rounded-xl border border-[#5A2A2A] bg-[#1A0D0D] px-4 py-3 text-sm text-[#FF9A92]">
          {startErr}
        </p>
      )}

      {/* My devotionals */}
      <section aria-labelledby="devo-mine" className={`${card} flex flex-col gap-2`} data-testid="devo-mine">
        <h2 id="devo-mine" className={sectionTitle}>
          My devotionals
        </h2>
        {mine === null || status === "loading" ? (
          <p className="m-0 text-sm text-text-muted" role="status">
            Loading…
          </p>
        ) : mine.length === 0 ? (
          <p className="m-0 text-sm text-text-muted">Nothing started yet. Start today’s devotional above, or pick a day from the archive.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {mine.map(({ devo, progress }) => (
              <li key={devo.id} className="flex items-stretch gap-1.5">
                <Link
                  href={noteHref(devo.note_id)}
                  data-testid="mine-item"
                  className="flex min-h-14 min-w-0 flex-1 items-center gap-3.5 rounded-xl border border-border bg-bg px-3.5 py-2 hover:bg-surface-2"
                >
                  <span
                    aria-hidden="true"
                    className="size-4 shrink-0 rounded-[5px] shadow-[inset_0_0_0_1px_#3A3A3A]"
                    style={{ background: sepia.page }}
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate font-serif text-[17px] font-semibold">{devo.title}</span>
                    <span className="truncate text-[13px] text-text-muted">
                      {[shortDay(devo.devo_date), devo.passage_ref].filter(Boolean).join(" · ")}
                    </span>
                    <span className="truncate text-[13px] text-[#C4B5FD]">{progress}</span>
                  </span>
                </Link>
                <button
                  type="button"
                  aria-label={`Delete ${devo.title}`}
                  onClick={() => setToDelete(devo)}
                  className="flex w-11 shrink-0 items-center justify-center rounded-xl text-[20px] leading-none text-text-muted hover:bg-surface-2"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Archive */}
      <section aria-labelledby="devo-archive" className={`${card} flex flex-col gap-3`} data-testid="devo-archive">
        <div className="flex items-center gap-2">
          <h2 id="devo-archive" className={`${sectionTitle} flex-1`}>
            Archive
          </h2>
          <button
            type="button"
            aria-label="Previous month"
            disabled={monthIdx >= months.length - 1}
            onClick={() => changeMonth(months[monthIdx + 1])}
            className="flex size-11 items-center justify-center rounded-full border border-border-soft text-lg disabled:opacity-30"
          >
            ‹
          </button>
          <label className="sr-only" htmlFor="devo-month">
            Month
          </label>
          <select
            id="devo-month"
            value={month}
            onChange={(e) => changeMonth(e.target.value)}
            data-testid="month-select"
            className="h-11 rounded-xl border border-border-soft bg-bg px-3 text-sm"
          >
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label="Next month"
            disabled={monthIdx <= 0}
            onClick={() => changeMonth(months[monthIdx - 1])}
            className="flex size-11 items-center justify-center rounded-full border border-border-soft text-lg disabled:opacity-30"
          >
            ›
          </button>
        </div>
        {archiveErr ? (
          <div className="flex flex-col items-start gap-2" role="alert" data-testid="archive-error">
            <p className="m-0 text-sm text-text-muted">{archiveErr} Devotionals you already started are listed above.</p>
            <button
              type="button"
              onClick={() => {
                setArchiveErr(null);
                setEntries(null);
                setArchiveTry((n) => n + 1);
              }}
              className="h-11 rounded-xl border border-border-soft px-4 text-sm font-medium">
              Try again
            </button>
          </div>
        ) : entries === null ? (
          <p className="m-0 flex items-center gap-2 text-sm text-text-muted" role="status">
            <Spinner /> Loading {monthLabel(month)}…
          </p>
        ) : entries.length === 0 ? (
          <p className="m-0 text-sm text-text-muted">No devotionals in {monthLabel(month)}.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {entries.map((e) => {
              const started = startedIds.get(e.id);
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    data-testid="archive-item"
                    disabled={busy !== null}
                    onClick={() =>
                      started ? router.push(noteHref(started.note_id)) : void open(`a-${e.id}`, () => fetchDevotional({ id: e.id }))
                    }
                    className="flex min-h-12 w-full items-center gap-3.5 rounded-xl px-2.5 py-1.5 text-left hover:bg-surface-2 disabled:opacity-60"
                  >
                    <span className="w-14 shrink-0 text-[13px] text-text-muted">{shortDay(e.date)}</span>
                    <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{e.title}</span>
                    {busy === `a-${e.id}` ? (
                      <Spinner />
                    ) : (
                      <span className={`shrink-0 text-[13px] font-semibold ${started ? "text-[#C4B5FD]" : "text-text-muted"}`}>
                        {started ? "Continue" : "Start"}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {toDelete && (
        <ConfirmDialog
          title="Delete this devotional?"
          body={`“${toDelete.title}” and everything you wrote in it will be removed from this device. This cannot be undone.`}
          confirmLabel="Delete"
          destructive
          onCancel={() => setToDelete(null)}
          onConfirm={() => {
            const d = toDelete;
            setToDelete(null);
            void deleteDevo(d);
          }}
        />
      )}

      <footer className="pb-2 text-center text-[13px] text-text-muted">
        Devotionals from{" "}
        <a href={DEVO_SITE.url} target="_blank" rel="noopener noreferrer" className="text-[#C4B5FD] underline-offset-2 hover:underline">
          {DEVO_SITE.name}
        </a>
      </footer>
    </div>
  );
}
