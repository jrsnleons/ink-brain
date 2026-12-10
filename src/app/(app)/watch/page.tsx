"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageTitle } from "@/components/shell/Placeholder";
import { PlusIcon } from "@/components/shell/icons";
import { useAuth } from "@/lib/auth";
import { getStore, type Note } from "@/lib/data";
import { staggerProps } from "@/lib/motion";
import { parseYouTubeId, thumbnailUrl } from "@/lib/youtube";

function whenLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === today.toDateString()) return `Today, ${time}`;
  return `${d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" })}, ${time}`;
}

export default function WatchPage() {
  const { status } = useAuth();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (status === "loading" || status === "signed-out") return;
    let cancelled = false;
    getStore()
      .listNotes()
      .then((all) => {
        if (cancelled) return;
        setNotes(all.filter((n) => n.type === "video").sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)));
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) {
          setNotes([]);
          setError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [status]);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-end gap-4">
        <div className="flex flex-1 flex-col gap-1">
          <PageTitle>Watch &amp; write</PageTitle>
          <span className="text-[13px] text-text-muted">Take notes beside a YouTube video. Every line remembers when you wrote it.</span>
        </div>
        <Link
          href="/new/?type=video"
          aria-label="New watch and write note"
          className="flex size-11 shrink-0 items-center justify-center gap-2 rounded-full bg-accent text-on-accent md:h-11 md:w-auto md:rounded-xl md:px-4 md:text-sm md:font-semibold"
        >
          <PlusIcon size={18} />
          <span className="hidden md:inline">New watch &amp; write</span>
        </Link>
      </header>

      {error && (
        <p role="alert" className="rounded-[10px] border border-[#5A2A2A] bg-[#1A0D0D] px-3 py-2 text-[13px] text-[#F5A3A3]">
          Could not load your video notes
        </p>
      )}

      {notes === null ? (
        <div role="status" aria-label="Loading video notes" className="flex flex-col gap-2.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="m-skeleton h-[84px] rounded-[14px] border border-[#1F1F1F] bg-[#0A0A0A]" />
          ))}
        </div>
      ) : notes.length === 0 ? (
        <section className="flex min-h-[200px] flex-col items-center justify-center gap-3 rounded-[18px] border border-border-soft bg-surface px-6 py-10 text-center">
          <h2 className="m-0 font-serif text-[19px] font-semibold">No video notes yet</h2>
          <p className="m-0 max-w-sm text-sm text-text-muted">Paste a YouTube link and write beside it, like at a sermon or a lecture.</p>
          <Link href="/new/?type=video" className="mt-1 flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent">
            <PlusIcon size={16} />
            New watch &amp; write
          </Link>
        </section>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0" aria-label="Video notes" data-testid="watch-list">
          {notes.map((n, i) => {
            const id = n.video_url ? parseYouTubeId(n.video_url) : null;
            return (
              <li key={n.id} {...staggerProps(i)}>
                <Link
                  href={`/note/?id=${encodeURIComponent(n.id)}`}
                  className="flex min-h-[84px] items-center gap-3.5 rounded-[14px] border border-[#1F1F1F] bg-[#0A0A0A] p-3 hover:bg-[#0D0D0D] md:gap-4 md:px-4"
                >
                  {id ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumbnailUrl(id)} alt="" width={128} height={72} loading="lazy" className="h-[72px] w-[128px] shrink-0 rounded-lg bg-[#141414] object-cover max-sm:w-[96px]" />
                  ) : (
                    <span aria-hidden="true" className="flex h-[72px] w-[128px] shrink-0 items-center justify-center rounded-lg bg-[#141414] text-text-muted max-sm:w-[96px]">
                      No video
                    </span>
                  )}
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="truncate text-[15px] font-medium">{n.title.trim() || "Untitled"}</span>
                    <span className="truncate text-xs text-text-muted">
                      YouTube{id ? ` · ${id}` : ""}
                    </span>
                    <span className="text-xs text-text-muted">Last written {whenLabel(n.updated_at)}</span>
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
