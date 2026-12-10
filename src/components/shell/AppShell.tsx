"use client";

import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { toggleSidebar, useSidebarMode } from "@/lib/shell/sidebar";
import { SidebarIcon } from "./icons";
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
  const sidebar = useSidebarMode();

  // Ctrl/Cmd + \ shows or hides the sidebar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === "\\" || e.code === "Backslash")) {
        // Some input methods use Ctrl+\ while typing: leave it to them in a text field (P-4).
        const t = e.target as HTMLElement | null;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="flex h-dvh w-full overflow-hidden bg-bg text-text">
      {!hideRail && <Rail />}
      {!hideRail && sidebar === "hidden" && (
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label="Show sidebar"
          title="Show sidebar (Ctrl+\\)"
          data-testid="sidebar-show"
          className={`m-rise-in fixed left-2 z-40 hidden size-11 items-center justify-center rounded-xl border border-border bg-black text-text-muted opacity-70 hover:opacity-100 focus-visible:opacity-100 tab:flex ${
            immersive ? "top-16" : "top-2"
          }`}
        >
          <SidebarIcon />
        </button>
      )}
      <main
        id="main"
        // Content fades and rises in on route changes while the rail and tabs stay put.
        // The note routes hold the ink canvas, which never animates.
        key={immersive ? "immersive" : pathname}
        className={
          immersive
            ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]"
            : `@container m-route flex min-w-0 flex-1 flex-col overflow-y-auto px-5 pb-[calc(88px+env(safe-area-inset-bottom))] tab:px-6 tab:pb-8 rail:px-9 ${sidebar === "hidden" ? "pt-6 tab:pt-[60px]" : "pt-6"}`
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
