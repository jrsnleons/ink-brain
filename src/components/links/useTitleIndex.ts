"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth";
import { getStore, type Note } from "@/lib/data";
import type { WikiLink } from "@/lib/links/parse";
import { buildTitleIndex, resolveWith, type TitleIndex } from "@/lib/links/service";

/** Every note by title, so [[links]] can be drawn as resolved or unresolved. `refresh` after creating a note. */
export function useTitleIndex(): { index: TitleIndex; resolve(link: Pick<WikiLink, "full" | "target">): Note | null; refresh(): void } {
  const { status } = useAuth();
  const [notes, setNotes] = useState<Note[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (status === "loading") return;
    let cancelled = false;
    getStore()
      .listNotes()
      .then((list) => !cancelled && setNotes(list))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [status, tick]);
  const index = useMemo(() => buildTitleIndex(notes), [notes]);
  const resolve = useCallback((link: Pick<WikiLink, "full" | "target">) => resolveWith(index, link), [index]);
  const refresh = useCallback(() => setTick((t) => t + 1), []);
  return { index, resolve, refresh };
}
