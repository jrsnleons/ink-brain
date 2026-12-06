"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { NoteEditor } from "@/components/canvas/NoteEditor";
import { WatchEditor } from "@/components/watch/WatchEditor";
import { useAuth } from "@/lib/auth";
import { getStore } from "@/lib/data";

/** Watch & write notes get their own editor; everything else uses NoteEditor. */
function useIsVideo(id: string | null): boolean | null {
  const { status } = useAuth();
  const [found, setFound] = useState<{ id: string; video: boolean } | null>(null);
  useEffect(() => {
    if (!id || status === "loading") return;
    let cancelled = false;
    getStore()
      .getNote(id)
      .then((n) => !cancelled && setFound({ id, video: n?.type === "video" }))
      .catch(() => !cancelled && setFound({ id, video: false }));
    return () => {
      cancelled = true;
    };
  }, [id, status]);
  return found && found.id === id ? found.video : null;
}

function NoteRoute() {
  const params = useSearchParams();
  const id = params.get("id");
  const view = params.get("view") === "text" ? "text" : "ink";
  const video = useIsVideo(id);
  if (!id) {
    return (
      <div className="flex h-full flex-1 flex-col items-center justify-center gap-3 bg-black text-[#EDEDED]">
        <p className="font-serif text-xl font-semibold">Note not found</p>
        <Link href="/" className="flex h-11 items-center rounded-xl border border-[#2A2A2A] px-4 text-sm font-medium hover:bg-[#141414]">
          Back to home
        </Link>
      </div>
    );
  }
  if (video === null) return <div className="flex-1 bg-black" />;
  if (video) return <WatchEditor key={id} noteId={id} />;
  return <NoteEditor key={id} noteId={id} initialView={view} />;
}

export default function NotePage() {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-black">
      <Suspense fallback={<div className="flex-1 bg-black" />}>
        <NoteRoute />
      </Suspense>
    </div>
  );
}
