"use client";

import { useEffect } from "react";
import { registerBackButton } from "./back";

/** Mount once in the root layout. Registers native-only handlers (hardware back button); renders nothing. */
export function NativeInit() {
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    registerBackButton().then((c) => {
      if (cancelled) c();
      else cleanup = c;
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);
  return null;
}
