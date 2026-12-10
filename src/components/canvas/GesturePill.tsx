"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePresence } from "@/lib/motion";
import type { TapGesture } from "@/lib/tools/tapGestures";

const SHOW_MS = 1100;

interface Pill {
  id: number;
  text: string;
}

/** A small transient pill near the top: "Undo", "Redo", or "Nothing to undo". Uses the toast motion tokens. */
function GesturePill({ pill, onDone }: { pill: Pill | null; onDone(): void }) {
  const id = pill?.id;
  useEffect(() => {
    if (id === undefined) return;
    const t = setTimeout(onDone, SHOW_MS);
    return () => clearTimeout(t);
  }, [id, onDone]);
  const [shown, setShown] = useState(pill);
  if (pill && pill !== shown) setShown(pill);
  const { mounted, closing } = usePresence(!!pill, 120);
  if (!mounted || !shown) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-14 z-30 flex justify-center px-3">
      <div
        key={shown.id}
        data-closing={closing ? "" : undefined}
        role="status"
        aria-live="polite"
        data-testid="gesture-pill"
        className="m-toast flex h-9 items-center rounded-full border border-[#262626] bg-black px-4 text-sm font-medium text-[#EDEDED] shadow-[0_8px_30px_rgba(0,0,0,0.8)]"
      >
        {shown.text}
      </div>
    </div>
  );
}

/**
 * Wire a surface's tap gestures to its undo history. `onTapGesture` goes to the canvas; render `pill` inside the
 * relative box over the canvas. With nothing to undo or redo it only shows "Nothing to undo".
 */
export function useTapUndo(h: { canUndo: boolean; canRedo: boolean; undo(): void; redo(): void }): {
  onTapGesture(g: TapGesture): void;
  pill: ReactNode;
} {
  const latest = useRef(h);
  useLayoutEffect(() => {
    latest.current = h;
  });
  const [pill, setPill] = useState<Pill | null>(null);
  const seq = useRef(0);
  const onTapGesture = useCallback((g: TapGesture) => {
    const s = latest.current;
    const can = g === "undo" ? s.canUndo : s.canRedo;
    if (can) {
      if (g === "undo") s.undo();
      else s.redo();
    }
    seq.current += 1;
    setPill({ id: seq.current, text: can ? (g === "undo" ? "Undo" : "Redo") : g === "undo" ? "Nothing to undo" : "Nothing to redo" });
  }, []);
  const done = useCallback(() => setPill(null), []);
  return { onTapGesture, pill: <GesturePill pill={pill} onDone={done} /> };
}
