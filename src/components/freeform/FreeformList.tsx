"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PageTitle } from "@/components/shell/Placeholder";
import { PlusIcon } from "@/components/shell/icons";
import { useAuth } from "@/lib/auth";
import { getStore, type Note } from "@/lib/data";
import { staggerProps } from "@/lib/motion";
import type { Stroke } from "@/lib/ink/types";
import { PAPERS, type PaperId } from "@/lib/paper";
import { CanvasThumb } from "./CanvasThumb";

type Item = { note: Note; strokes: Stroke[] };

const SWATCH: Record<PaperId, string> = { sepia: "#EBDDBF", white: "#FFFFFF", black: "#0B0B0C" };

function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}

export function FreeformList() {
  const { status } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<Item[] | null>(null);
  const [paper, setPaper] = useState<PaperId>("white");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === "loading" || status === "signed-out") return;
    let cancelled = false;
    (async () => {
      const store = getStore();
      const notes = (await store.listNotes()).filter((n) => n.type === "freeform");
      notes.sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0));
      const loaded = await Promise.all(
        notes.map(async (note): Promise<Item> => {
          const pages = await store.listPages(note.id).catch(() => []);
          return { note, strokes: pages.find((p) => p.index === 0)?.strokes ?? [] };
        }),
      );
      if (!cancelled) setItems(loaded);
    })().catch((err) => {
      console.error(err);
      if (!cancelled) setItems([]);
    });
    return () => {
      cancelled = true;
    };
  }, [status]);

  async function create() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const note = await getStore().createNote({ type: "freeform", title: "Untitled canvas", paper, pattern: "dotted" });
      router.push(`/note/?id=${encodeURIComponent(note.id)}`);
    } catch (err) {
      console.error(err);
      setError("Could not create the canvas. Try again");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <PageTitle>Freeform</PageTitle>
          <p className="m-0 mt-1 text-sm text-text-muted">Endless canvases for sermon notes and mind maps</p>
        </div>
        <div role="group" aria-label="Paper for the new canvas" className="flex items-center gap-1">
          <span className="mr-1 text-xs text-text-muted">Paper</span>
          {(Object.keys(PAPERS) as PaperId[]).map((id) => (
            <button
              key={id}
              type="button"
              aria-label={`${PAPERS[id].label} paper`}
              aria-pressed={paper === id}
              onClick={() => setPaper(id)}
              className="flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA]"
            >
              <span
                className="block size-7 rounded-full"
                style={{ background: SWATCH[id], border: `2px solid ${paper === id ? "#A78BFA" : "#3A3A3A"}`, boxShadow: "inset 0 0 0 1px #3A3A3A" }}
              />
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void create()}
          disabled={busy}
          data-testid="new-canvas"
          className="flex h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60"
        >
          <PlusIcon size={18} />
          New canvas
        </button>
      </div>

      {error && (
        <p role="alert" className="m-0 text-sm text-[#FF7B72]">
          {error}
        </p>
      )}

      {items === null ? (
        <div role="status" aria-label="Loading canvases" className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 @[60rem]:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="m-skeleton h-[200px] rounded-[14px] border border-[#262626] bg-[#0A0A0A]" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#262626] px-6 py-12 text-center">
          <p className="m-0 font-serif text-lg font-semibold">No canvases yet</p>
          <p className="m-0 mt-1 text-sm text-text-muted">Tap New canvas to start writing anywhere, zoom out and keep going.</p>
        </div>
      ) : (
        <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 min-[480px]:grid-cols-2 @[60rem]:grid-cols-3" data-testid="freeform-list">
          {items.map(({ note, strokes }, i) => (
            <li key={note.id} {...staggerProps(i)}>
              <Link
                href={`/note/?id=${encodeURIComponent(note.id)}`}
                className="block overflow-hidden rounded-[14px] border border-[#262626] bg-[#0A0A0A] outline-none hover:border-[#3A3A3A] focus-visible:ring-2 focus-visible:ring-[#A78BFA]"
              >
                <CanvasThumb strokes={strokes} paper={note.paper} pattern={note.pattern} label={`Preview of ${note.title || "Untitled canvas"}`} />
                <div className="flex min-h-11 flex-col justify-center gap-0.5 px-3.5 py-2.5">
                  <span className="truncate font-serif text-[17px] font-semibold">{note.title || "Untitled canvas"}</span>
                  <span className="text-xs text-text-muted">
                    {when(note.updated_at)} · {strokes.length} {strokes.length === 1 ? "stroke" : "strokes"}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
