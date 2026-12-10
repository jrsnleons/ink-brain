// The view (pan and zoom) a person left a note at, kept on this device only. Everything is try/catch.
import type { Viewport } from "@/lib/ink/types";
import { parseViewport } from "./transform";

const VIEW_KEY = (id: string) => `inkbrain:view:${id}`;
export const LOCK_KEY = "inkbrain:view-lock";

export function loadView(noteId: string): Viewport | null {
  try {
    const raw = window.localStorage.getItem(VIEW_KEY(noteId));
    // Old saves may carry a rotation; parseViewport drops it (the canvas no longer rotates).
    return raw ? parseViewport(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveView(noteId: string, viewport: Viewport | null): void {
  try {
    if (viewport) window.localStorage.setItem(VIEW_KEY(noteId), JSON.stringify(viewport));
  } catch {
    /* private mode or blocked storage: the view just is not remembered */
  }
}

export function loadLock(): boolean {
  try {
    return window.localStorage.getItem(LOCK_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveLock(on: boolean): void {
  try {
    window.localStorage.setItem(LOCK_KEY, on ? "1" : "0");
  } catch {
    /* the lock still applies for this visit */
  }
}
