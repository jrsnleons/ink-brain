"use client";

import { useSyncExternalStore } from "react";
import { useToolSettings, type Hand } from "@/lib/tools/settings";

/** "side": a vertical strip (landscape). "bottom": a horizontal pill (portrait, phones). */
export type ToolbarPlacement = "side" | "bottom";

export const STRIP_WIDTH = 56;
export const PILL_HEIGHT = 52;
export const EDGE_GAP = 12;
/** Room the writing area leaves for the toolbar, so ink is never under it. */
export const SIDE_INSET = EDGE_GAP + STRIP_WIDTH + 4;
export const BOTTOM_INSET = EDGE_GAP + PILL_HEIGHT + 4;

export function placementFor(width: number, height: number): ToolbarPlacement {
  return width > height ? "side" : "bottom";
}

export interface Insets {
  left: number;
  right: number;
  bottom: number;
}

/** Padding for the canvas container. The strip sits on the edge opposite the writing hand. */
export function insetsFor(placement: ToolbarPlacement, hand: Hand): Insets {
  if (placement === "bottom") return { left: 0, right: 0, bottom: BOTTOM_INSET };
  return hand === "right" ? { left: SIDE_INSET, right: 0, bottom: 0 } : { left: 0, right: SIDE_INSET, bottom: 0 };
}

function subscribe(fn: () => void): () => void {
  window.addEventListener("resize", fn);
  window.addEventListener("orientationchange", fn);
  return () => {
    window.removeEventListener("resize", fn);
    window.removeEventListener("orientationchange", fn);
  };
}

const snapshot = (): ToolbarPlacement => placementFor(window.innerWidth, window.innerHeight);
const serverSnapshot = (): ToolbarPlacement => "bottom";

export function useToolbarPlacement(): ToolbarPlacement {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

/** Placement plus the padding the canvas should leave. Use it around a `floating` Toolbar. */
export function useToolbarLayout(): { placement: ToolbarPlacement; hand: Hand; insets: Insets } {
  const placement = useToolbarPlacement();
  const { hand } = useToolSettings();
  return { placement, hand, insets: insetsFor(placement, hand) };
}
