"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, type ReactNode } from "react";
import { useIndicator } from "@/components/ui/useIndicator";
import { HomeIcon, JournalTabIcon, PlusIcon, PrayersIcon, SearchIcon } from "./icons";

type TabDef = { href: string; label: string; icon: ReactNode };

const HOME: TabDef = { href: "/", label: "Home", icon: <HomeIcon size={22} /> };
const JOURNAL: TabDef = { href: "/journal/", label: "Journal", icon: <JournalTabIcon size={22} /> };
const PRAYERS: TabDef = { href: "/prayers/", label: "Prayers", icon: <PrayersIcon size={22} /> };
const SEARCH: TabDef = { href: "/search/", label: "Search", icon: <SearchIcon size={22} /> };

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname.startsWith(href.replace(/\/$/, ""));
}

function Tab({ tab, pathname }: { tab: TabDef; pathname: string }) {
  const active = isActive(pathname, tab.href);
  return (
    <Link
      href={tab.href}
      aria-current={active ? "page" : undefined}
      data-active={active ? "true" : undefined}
      className={`flex min-h-11 min-w-14 flex-col items-center justify-center gap-[3px] text-[11px] ${
        active ? "font-semibold text-text-strong" : "text-text-muted"
      }`}
    >
      {tab.icon}
      {tab.label}
    </Link>
  );
}

export function BottomTabs() {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);
  const activeHref = [HOME, JOURNAL, PRAYERS, SEARCH].find((t) => isActive(pathname, t.href))?.href ?? "";
  const bar = useIndicator(navRef, activeHref);
  return (
    <nav
      ref={navRef}
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 flex h-[calc(72px+env(safe-area-inset-bottom))] items-center justify-around border-t border-border bg-bg px-2 pb-[calc(6px+env(safe-area-inset-bottom))] tab:hidden"
    >
      {/* A short bar above the active tab slides between tabs (transform only). */}
      <span
        aria-hidden="true"
        data-testid="tab-bar"
        data-instant={bar.instant ? "" : undefined}
        className="m-slider pointer-events-none absolute left-0 top-0 h-0.5"
        style={{ transform: `translateX(${bar.x + bar.w / 2 - 14}px)`, width: 28, opacity: bar.visible ? 1 : 0 }}
      >
        <span className="block h-full w-full rounded-b-full bg-accent" />
      </span>
      <Tab tab={HOME} pathname={pathname} />
      <Tab tab={JOURNAL} pathname={pathname} />
      <Link
        href="/new/"
        aria-label="New note"
        className="flex size-[52px] items-center justify-center rounded-full bg-accent text-on-accent"
      >
        <PlusIcon size={22} />
      </Link>
      <Tab tab={PRAYERS} pathname={pathname} />
      <Tab tab={SEARCH} pathname={pathname} />
    </nav>
  );
}
