"use client";

import { useEffect, useRef, useState } from "react";

export type SaveState = "saving" | "saved" | "retrying" | "error" | string;

/** The words for each state. "retrying": a save failed and will be tried again by itself. */
export function saveLabel(state: SaveState): string {
  return state === "saving" ? "Saving…" : state === "retrying" ? "Couldn't save — retrying" : state === "error" ? "Not saved" : "Saved";
}

/**
 * "Saving…" / "Saved" / "Not saved" that cross-fades between states, with a
 * small check that pops in when a save completes. Fixed footprint so the
 * toolbar around it never shifts.
 */
export function SaveStatus({ state, className = "" }: { state: SaveState; className?: string }) {
  const text = saveLabel(state);
  const [prev, setPrev] = useState<string | null>(null);
  const [cur, setCur] = useState(text);
  const timer = useRef<number | undefined>(undefined);
  if (text !== cur) {
    setPrev(cur);
    setCur(text);
  }
  useEffect(() => {
    if (prev === null) return;
    timer.current = window.setTimeout(() => setPrev(null), 180);
    return () => window.clearTimeout(timer.current);
  }, [prev]);
  return (
    <span
      role="status"
      aria-live="polite"
      data-testid="save-status"
      data-state={state === "saving" ? "saving" : state === "retrying" ? "retrying" : state === "error" ? "error" : "saved"}
      className={`relative inline-grid shrink-0 items-center text-xs ${state === "error" ? "text-[#FF7B72]" : "text-[#9A9A9A]"} ${className}`}
    >
      {prev !== null && (
        <span aria-hidden="true" className="m-leave col-start-1 row-start-1">
          {prev}
        </span>
      )}
      <span key={cur} className={`col-start-1 row-start-1 inline-flex items-center gap-1 ${prev !== null ? "m-fade-in" : ""}`}>
        {cur === "Saved" && prev !== null && (
          <svg className="m-pop" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        )}
        {cur}
      </span>
    </span>
  );
}
