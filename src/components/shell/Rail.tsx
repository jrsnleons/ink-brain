"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { PAPERS, type PaperId } from "@/lib/paper";
import {
  CheckIcon,
  DeviceIcon,
  FreeformIcon,
  HomeIcon,
  JournalIcon,
  Logo,
  PlusIcon,
  PrayersIcon,
  SearchIcon,
  SettingsIcon,
  TagsIcon,
  WatchIcon,
} from "./icons";

type NavItem = { href: string; label: string; icon: ReactNode };

const NAV: NavItem[] = [
  { href: "/", label: "Home", icon: <HomeIcon /> },
  { href: "/journal/", label: "Journal", icon: <JournalIcon /> },
  { href: "/prayers/", label: "Prayers", icon: <PrayersIcon /> },
  { href: "/freeform/", label: "Freeform", icon: <FreeformIcon /> },
  { href: "/watch/", label: "Watch & write", icon: <WatchIcon /> },
  { href: "/search/", label: "Search", icon: <SearchIcon /> },
  { href: "/tags/", label: "Tags", icon: <TagsIcon /> },
];

// Static sample until notebooks come from the data layer (phase 2+).
const NOTEBOOKS: { name: string; count: number; href: string; paper: PaperId }[] = [
  { name: "Prayer journal", count: 48, href: "/journal/", paper: "sepia" },
  { name: "Sermon notes", count: 12, href: "/freeform/", paper: "white" },
  { name: "Web excerpts", count: 31, href: "/search/", paper: "black" },
  { name: "Quick notes", count: 87, href: "/", paper: "white" },
];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname.startsWith(href.replace(/\/$/, ""));
}

function NavLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const active = isActive(pathname, item.href);
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-nav px-3 text-sm ${
        active ? "bg-elevated font-semibold text-text-strong" : "font-medium text-text-muted hover:text-text"
      }`}
    >
      {item.icon}
      {item.label}
    </Link>
  );
}

export function Rail() {
  const pathname = usePathname();
  const { status } = useAuth();
  const synced = status === "signed-in";

  return (
    <nav
      aria-label="Main"
      className="hidden h-full w-[220px] shrink-0 flex-col gap-4 overflow-y-auto border-r border-border bg-bg px-3.5 py-5 md:flex"
    >
      <div className="flex items-center gap-2.5 px-1.5">
        <Logo />
        <span className="font-serif text-[22px] font-semibold">Inkbrain</span>
      </div>

      <Link
        href="/new/"
        className="flex h-11 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-on-accent"
      >
        <PlusIcon size={16} />
        New note
      </Link>

      <div className="flex flex-col gap-0.5">
        {NAV.map((item) => (
          <NavLink key={item.href} item={item} pathname={pathname} />
        ))}
      </div>

      <div className="flex flex-col gap-0.5">
        <span className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
          Notebooks
        </span>
        {NOTEBOOKS.map((b) => (
          <Link
            key={b.name}
            href={b.href}
            className="flex min-h-11 items-center gap-2.5 rounded-nav px-3 text-sm text-text"
          >
            <span
              className="size-3.5 rounded-[4px] shadow-[inset_0_0_0_1px_#3A3A3A]"
              style={{ background: PAPERS[b.paper].page }}
              aria-hidden="true"
            />
            <span className="flex-1">{b.name}</span>
            <span className="text-xs text-text-muted">{b.count}</span>
          </Link>
        ))}
      </div>

      <div className="mt-auto flex flex-col gap-2">
        <NavLink item={{ href: "/settings/", label: "Settings", icon: <SettingsIcon /> }} pathname={pathname} />
        <div className="flex items-center gap-2.5 rounded-xl border border-border-soft px-3 py-2.5">
          {synced ? (
            <CheckIcon className="shrink-0 text-success" />
          ) : (
            <DeviceIcon className="shrink-0 text-[#7A7A7A]" />
          )}
          <div className="flex flex-col gap-0.5">
            <span className="text-[13px]">{synced ? "Synced · locked to you" : "On this device only"}</span>
            <span className="text-xs text-text-muted">{synced ? "Tablet · phone · web" : "Not synced"}</span>
          </div>
        </div>
      </div>
    </nav>
  );
}
