"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useFocusMode } from "@/components/shell/FocusMode";
import { useAuth } from "@/lib/auth";
import { getStore } from "@/lib/data";
import { Backlinks } from "./Backlinks";

/** Collapsible "Linked mentions (n)" bar under the canvas in the ink view (the text view has its own section). */
export function InkLinksBar({ noteId }: { noteId: string }) {
  const params = useSearchParams();
  const { focus } = useFocusMode();
  const { status } = useAuth();
  const [title, setTitle] = useState<string | null>(null);
  useEffect(() => {
    if (status === "loading") return;
    let cancelled = false;
    getStore()
      .getNote(noteId)
      .then((n) => !cancelled && setTitle(n?.title ?? ""))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [noteId, status]);
  if (focus || params.get("view") === "text" || title === null) return null;
  return (
    <div className="shrink-0 bg-black pt-1" data-testid="ink-links-bar">
      {/* The editor switches views without a navigation, so hide the bar by what is on screen. */}
      <style>{`body:has([data-testid="text-view"]) [data-testid="ink-links-bar"]{display:none}`}</style>
      <Backlinks noteId={noteId} noteTitle={title} variant="bar" />
    </div>
  );
}
