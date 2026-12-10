"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { getDevotionalStore } from "@/lib/data";
import { fetchDevotional } from "@/lib/devo/client";
import { noteHref, startDevotional } from "@/lib/devo/start";
import type { DevoResponse } from "@/lib/devo/types";
import { PAPERS } from "@/lib/paper";

const sepia = PAPERS.sepia;

/** Small "Today's devotional" card for the home screen. Shows nothing until today's devotional is known. */
export function DevoHomeCard() {
  const router = useRouter();
  const { status } = useAuth();
  const [today, setToday] = useState<DevoResponse | null>(null);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (status === "loading" || status === "signed-out") return;
    let cancelled = false;
    (async () => {
      try {
        const d = await fetchDevotional();
        const existing = await getDevotionalStore().findDevotionalBySource(d.source_id);
        if (cancelled) return;
        setToday(d);
        setNoteId(existing?.note_id ?? null);
      } catch {
        // Offline with nothing cached: the card just is not shown. The Devotional page explains.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status]);

  if (!today) return null;

  async function go() {
    if (noteId) {
      router.push(noteHref(noteId));
      return;
    }
    if (!today || busy) return;
    setBusy(true);
    setError(false);
    try {
      const { noteId: id } = await startDevotional(today);
      router.push(noteHref(id));
    } catch (err) {
      console.error(err);
      setError(true);
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Today’s devotional"
      data-testid="home-devo"
      className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[18px] px-5 py-4"
      style={{ background: sepia.page, color: sepia.ink }}
    >
      <div className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em]" style={{ color: sepia.accent }}>
          Today’s devotional
        </span>
        <span className="truncate font-serif text-[22px] font-semibold leading-tight">{today.title}</span>
        <span className="text-[13px]" style={{ opacity: 0.75 }}>
          {today.passage_ref}
        </span>
        {error && (
          <span role="alert" className="text-[13px]" style={{ color: "#9B2C1F" }}>
            Couldn’t start it. Try again.
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={() => void go()}
        disabled={busy}
        data-testid="home-devo-go"
        className="flex h-11 shrink-0 items-center justify-center rounded-xl px-5 text-sm font-semibold disabled:opacity-60"
        style={{ background: sepia.accent, color: sepia.page }}
      >
        {noteId ? "Continue" : "Start"}
      </button>
    </section>
  );
}
