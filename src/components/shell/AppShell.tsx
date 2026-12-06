import type { ReactNode } from "react";
import { BottomTabs } from "./BottomTabs";
import { Rail } from "./Rail";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-dvh w-full overflow-hidden bg-bg text-text">
      <Rail />
      <main
        id="main"
        className="flex min-w-0 flex-1 flex-col overflow-y-auto px-5 pb-[calc(88px+env(safe-area-inset-bottom))] pt-6 md:px-9 md:pb-8"
      >
        {children}
      </main>
      <BottomTabs />
    </div>
  );
}
