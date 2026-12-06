"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

/** Duration tokens in ms; they mirror --dur-1..3 in globals.css. */
export const DUR = { fast: 120, base: 180, slow: 240 } as const;

/** Items past this index appear instantly in a staggered list. */
export const STAGGER_MAX = 8;
export const STAGGER_STEP_MS = 30;

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The wait before something unmounts after its exit animation starts. */
export function exitMs(ms: number): number {
  return prefersReducedMotion() ? 0 : ms;
}

/**
 * Keep an element mounted while its exit animation plays.
 * `mounted` is what to render; `closing` is when to set data-closing.
 */
export function usePresence(open: boolean, ms: number = DUR.base): { mounted: boolean; closing: boolean } {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    if (open || !mounted) return;
    const t = window.setTimeout(() => setMounted(false), exitMs(ms));
    return () => window.clearTimeout(t);
  }, [open, mounted, ms]);
  return { mounted: open || mounted, closing: !open && mounted };
}

/**
 * For components whose parent unmounts them from a close callback: `exit(fn)`
 * plays the exit animation (closing = true) and calls `fn` once it is done.
 */
export function useExit(ms: number = DUR.base): { closing: boolean; exit(fn: () => void): void } {
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const exit = useCallback(
    (fn: () => void) => {
      if (closingRef.current) return;
      closingRef.current = true;
      setClosing(true);
      timer.current = window.setTimeout(fn, exitMs(ms));
    },
    [ms],
  );
  return { closing, exit };
}

type ItemMotion = { className?: string; style?: CSSProperties };

/** Motion for the nth item of a staggered list (rise-in), or none past the cap. */
export function staggerProps(index: number): ItemMotion {
  if (index >= STAGGER_MAX) return {};
  return { className: "m-rise-in", style: { animationDelay: `${index * STAGGER_STEP_MS}ms` } };
}

/**
 * Per-item motion for a list that loads once and then grows: the first batch
 * rises in with a stagger; ids that show up later scale in.
 * Pass `null` while loading.
 */
export function useListMotion(
  ids: readonly string[] | null,
  firstLoad: "stagger" | "none" = "stagger",
): (id: string, index: number) => ItemMotion {
  const [initial, setInitial] = useState<ReadonlySet<string> | null>(null);
  if (ids && initial === null) setInitial(new Set(ids));
  return (id, index) => {
    if (initial === null || initial.has(id)) return firstLoad === "stagger" ? staggerProps(index) : {};
    return { className: "m-scale-in" };
  };
}

/** True once `value` differs from what it was on first render (skip the animation for what was already there). */
export function useChangedSinceMount<T>(value: T): boolean {
  const [first] = useState(value);
  return value !== first;
}

export type ExitItem<T> = { item: T; key: string; leaving: boolean };

/**
 * Returns `items` plus, for `ms` after each removal, a "leaving" copy of the
 * removed item at its old position so it can fade out instead of vanishing.
 */
export function useExitList<T>(items: readonly T[], keyOf: (t: T) => string, ms: number = DUR.fast): ExitItem<T>[] {
  const keys = items.map(keyOf);
  const sig = keys.join("\u0001");
  const [prev, setPrev] = useState<{ sig: string; items: readonly T[] }>({ sig, items });
  const [ghosts, setGhosts] = useState<{ item: T; key: string; index: number }[]>([]);
  if (sig !== prev.sig) {
    const now = new Set(keys);
    const removed = prev.items.map((item, index) => ({ item, index, key: keyOf(item) })).filter((x) => !now.has(x.key));
    setPrev({ sig, items });
    if (removed.length > 0 && !prefersReducedMotion()) setGhosts((g) => [...g.filter((x) => !now.has(x.key)), ...removed]);
  }
  useEffect(() => {
    if (ghosts.length === 0) return;
    const t = window.setTimeout(() => setGhosts([]), ms);
    return () => window.clearTimeout(t);
  }, [ghosts, ms]);

  const out: ExitItem<T>[] = items.map((item, i) => ({ item, key: keys[i], leaving: false }));
  const now = new Set(keys);
  for (const g of [...ghosts].sort((a, b) => a.index - b.index)) {
    if (now.has(g.key)) continue;
    out.splice(Math.min(g.index, out.length), 0, { item: g.item, key: g.key, leaving: true });
  }
  return out;
}
