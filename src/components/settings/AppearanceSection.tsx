"use client";

import { setSidebarMode, useSidebarMode, type SidebarMode } from "@/lib/shell/sidebar";

const OPTIONS: Array<{ id: SidebarMode; label: string }> = [
  { id: "auto", label: "Auto" },
  { id: "full", label: "Full" },
  { id: "icons", label: "Icons only" },
  { id: "hidden", label: "Hidden" },
];

const HINT: Record<SidebarMode, string> = {
  auto: "Icons in portrait, the full sidebar in landscape.",
  full: "Always show icons with names.",
  icons: "Always show the narrow icon strip. Press and hold an icon to see its name.",
  hidden: "The notes get the full width. A small button (or Ctrl+\\) brings the sidebar back.",
};

export function AppearanceSection() {
  const mode = useSidebarMode();
  return (
    <section
      aria-labelledby="appearance-title"
      className="flex flex-col gap-1 rounded-2xl border border-border-soft bg-surface px-[18px] py-4"
    >
      <h2 id="appearance-title" className="m-0 mb-1.5 font-serif text-lg font-semibold">
        Appearance
      </h2>
      <div className="flex flex-col gap-1.5 py-1">
        <span className="text-sm font-medium">Sidebar</span>
        <div
          role="radiogroup"
          aria-label="Sidebar"
          data-testid="sidebar-mode"
          className="flex gap-1 rounded-xl border border-border-soft bg-black p-1"
        >
          {OPTIONS.map((o) => {
            const on = o.id === mode;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setSidebarMode(o.id)}
                className={`h-11 flex-1 rounded-lg px-1 text-sm font-medium ${on ? "bg-[#1F1F1F] text-white" : "text-text-muted hover:text-white"}`}
              >
                {o.label}
              </button>
            );
          })}
        </div>
        <span className="text-xs leading-[17px] text-text-muted">{HINT[mode]}</span>
      </div>
    </section>
  );
}
