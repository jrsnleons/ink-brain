"use client";

import { useEffect, useState } from "react";

const KEY = "inkbrain.pen-seen";
const EVENT = "inkbrain:pen-seen";

function read(): boolean {
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** Call when a pointer event with pointerType "pen" is seen. Remembered for the session. */
export function markPenSeen(): void {
  let was = false;
  try {
    was = sessionStorage.getItem(KEY) === "1";
    sessionStorage.setItem(KEY, "1");
  } catch {
    /* storage blocked: still tell listeners on this page load */
  }
  if (!was) window.dispatchEvent(new Event(EVENT));
}

/** True once a pen has been seen this session. Starts false so server and first client render match. */
export function usePenSeen(): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const sync = () => setSeen(true);
    if (read()) sync();
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === "pen") markPenSeen();
    };
    window.addEventListener(EVENT, sync);
    window.addEventListener("pointerdown", onPointer, { capture: true, passive: true });
    window.addEventListener("pointermove", onPointer, { capture: true, passive: true });
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("pointermove", onPointer, true);
    };
  }, []);
  return seen;
}
