"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BottomTabs } from "./BottomTabs";
import { FocusProvider, useFocusMode } from "./FocusMode";
import { NativeInit } from "@/lib/native/NativeInit";
import { Rail } from "./Rail";

/** The note editor owns the whole main area (no padding, no outer scroll) and hides the phone tab bar. */
function isNoteRoute(pathname: string) {
  return pathname === "/note" || pathname.startsWith("/note/");
}

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const immersive = isNoteRoute(pathname);
  const { focus } = useFocusMode();
  const hideRail = immersive && focus;
  return (
    <div className="flex h-dvh w-full overflow-hidden bg-bg text-text">
      {!hideRail && <Rail />}
      <main
        id="main"
        // Content fades and rises in on route changes while the rail and tabs stay put.
        // The note routes hold the ink canvas, which never animates.
        key={immersive ? "immersive" : pathname}
        className={
          immersive
            ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]"
            : "m-route flex min-w-0 flex-1 flex-col overflow-y-auto px-5 pb-[calc(88px+env(safe-area-inset-bottom))] pt-6 tab:px-9 tab:pb-8"
        }
      >
        {children}
      </main>
      {!immersive && <BottomTabs />}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <FocusProvider>
      <NativeInit />
      <Shell>{children}</Shell>
    </FocusProvider>
  );
}
