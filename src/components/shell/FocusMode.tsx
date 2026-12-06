"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

type FocusValue = { focus: boolean; setFocus(on: boolean): void };

const FocusContext = createContext<FocusValue>({ focus: false, setFocus: () => {} });

/** Focus mode hides the rail, the bottom tabs and the editor header. AppShell reads it. */
export function FocusProvider({ children }: { children: ReactNode }) {
  const [focus, setFocus] = useState(false);
  const value = useMemo(() => ({ focus, setFocus }), [focus]);
  return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>;
}

export function useFocusMode(): FocusValue {
  return useContext(FocusContext);
}
