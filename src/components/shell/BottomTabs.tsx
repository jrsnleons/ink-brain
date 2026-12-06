"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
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
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 flex h-[calc(72px+env(safe-area-inset-bottom))] items-center justify-around border-t border-border bg-bg px-2 pb-[calc(6px+env(safe-area-inset-bottom))] tab:hidden"
    >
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
