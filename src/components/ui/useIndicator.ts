"use client";

import { useCallback, useLayoutEffect, useState, type RefObject } from "react";

export type IndicatorBox = { x: number; y: number; w: number; h: number; visible: boolean; instant: boolean };

const HIDDEN: IndicatorBox = { x: 0, y: 0, w: 0, h: 0, visible: false, instant: true };

/**
 * Measures the element inside `containerRef` that matches `[data-active="true"]`
 * so a single absolutely positioned pill can slide to it with a transform.
 * The first measure, a resize, and a jump from "no active item" are instant.
 * `key` re-measures (animated) when the active item changes.
 */
export function useIndicator(containerRef: RefObject<HTMLElement | null>, key: string | number): IndicatorBox {
  const [box, setBox] = useState<IndicatorBox>(HIDDEN);

  const measure = useCallback(
    (instant: boolean) => {
      const root = containerRef.current;
      if (!root) return;
      const el = root.querySelector<HTMLElement>('[data-active="true"]');
      if (!el) {
        setBox((b) => (b.visible ? { ...b, visible: false, instant: true } : b));
        return;
      }
      const r = root.getBoundingClientRect();
      const e = el.getBoundingClientRect();
      const next = {
        x: Math.round(e.left - r.left + root.scrollLeft),
        y: Math.round(e.top - r.top + root.scrollTop),
        w: Math.round(e.width),
        h: Math.round(e.height),
      };
      setBox((b) => ({ ...next, visible: true, instant: instant || !b.visible }));
    },
    [containerRef],
  );

  // The active item changed: slide.
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- measuring the DOM after layout
    measure(false);
  }, [key, measure]);

  // The container resized: jump, do not animate.
  useLayoutEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const ro = new ResizeObserver(() => measure(true));
    ro.observe(root);
    return () => ro.disconnect();
  }, [containerRef, measure]);

  return box;
}

export function indicatorStyle(b: IndicatorBox) {
  return {
    width: b.w,
    height: b.h,
    transform: `translate(${b.x}px, ${b.y}px)`,
    opacity: b.visible ? 1 : 0,
  };
}
