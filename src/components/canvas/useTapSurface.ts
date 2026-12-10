"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { getToolSettings } from "@/lib/tools/settings";
import { TapRecognizer, type TapGesture } from "@/lib/tools/tapGestures";

/**
 * Tap gestures (two fingers undo, three redo, one-finger double-tap undoes with Pen only) for the simple
 * scrolling ink canvases. It listens to the element's touch pointers next to the canvas's own handlers. The
 * movable-view canvas has the same logic built into its engine.
 *
 * `fingers()` is how many touches are down right now; the canvas uses it to drop a stroke a finger had begun
 * once a second finger lands (a tap is never a stroke).
 */
export function useTapSurface(
  ref: RefObject<HTMLElement | null>,
  o: { penOnly: boolean; onGesture?(g: TapGesture): void },
): { fingers(): number } {
  const [r] = useState(() => new TapRecognizer());
  const latest = useRef(o);
  useLayoutEffect(() => {
    latest.current = o;
  });
  const api = useMemo(() => ({ fingers: () => r.count }), [r]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const down = (e: PointerEvent) => {
      if (e.pointerType === "touch") r.down(e.pointerId, e.clientX, e.clientY, e.timeStamp);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") r.move(e.pointerId, e.clientX, e.clientY);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      if (e.type === "pointercancel") {
        r.cancel();
        return;
      }
      const ts = getToolSettings();
      const g = r.up(e.pointerId, e.clientX, e.clientY, e.timeStamp, {
        multiFinger: ts.tapUndo,
        doubleTap: ts.doubleTapUndo,
        penOnly: latest.current.penOnly,
      });
      if (g) latest.current.onGesture?.(g);
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      r.cancel();
    };
  }, [ref, r]);

  return api;
}
