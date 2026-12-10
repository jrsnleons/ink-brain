"use client";

// Sidebar (rail) preference. "auto" is an icon rail in portrait tablets and the full rail from 1000 CSS px.
import { useSyncExternalStore } from "react";

export type SidebarMode = "auto" | "full" | "icons" | "hidden";
export const SIDEBAR_MODES: SidebarMode[] = ["auto", "full", "icons", "hidden"];
export const SIDEBAR_KEY = "inkbrain:sidebar:v1";
/** Viewport width (CSS px) from which "auto" shows the full 220px rail. */
export const FULL_RAIL_MIN = 1000;

export function parseMode(v: unknown): SidebarMode {
  return typeof v === "string" && (SIDEBAR_MODES as string[]).includes(v) ? (v as SidebarMode) : "auto";
}

let mode: SidebarMode | null = null;
/** The mode shown again when "Show sidebar" is pressed after hiding. */
let lastVisible: SidebarMode = "auto";
const listeners = new Set<() => void>();

function read(): SidebarMode {
  try {
    return parseMode(window.localStorage.getItem(SIDEBAR_KEY));
  } catch {
    return "auto";
  }
}

export function getSidebarMode(): SidebarMode {
  if (mode === null) mode = read();
  return mode;
}

export function setSidebarMode(next: SidebarMode): void {
  const cur = getSidebarMode();
  if (cur !== "hidden") lastVisible = cur;
  mode = next;
  try {
    window.localStorage.setItem(SIDEBAR_KEY, next);
  } catch {
    /* private window: the choice lasts until reload */
  }
  listeners.forEach((l) => l());
}

export function toggleSidebar(): void {
  setSidebarMode(getSidebarMode() === "hidden" ? lastVisible : "hidden");
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === SIDEBAR_KEY) {
      mode = read();
      fn();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

export function useSidebarMode(): SidebarMode {
  return useSyncExternalStore(subscribe, getSidebarMode, () => "auto" as SidebarMode);
}

/** Whether the rail shows labels (the full rail) for a mode at a viewport width. */
export function isExpanded(m: SidebarMode, viewportWidth: number): boolean {
  if (m === "full") return true;
  if (m === "icons" || m === "hidden") return false;
  return viewportWidth >= FULL_RAIL_MIN;
}
