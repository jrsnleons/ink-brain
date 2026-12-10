"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, type ReactNode } from "react";
import { DevoIcon } from "@/components/devo/DevoIcon";
import { useAuth } from "@/lib/auth";
import { PAPERS, type PaperId } from "@/lib/paper";
import { indicatorStyle, useIndicator } from "@/components/ui/useIndicator";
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
  { href: "/devotional/", label: "Devotional", icon: <DevoIcon /> },
  { href: "/prayers/", label: "Prayers", icon: <PrayersIcon /> },
  { href: "/freeform/", label: "Freeform", icon: <FreeformIcon /> },
  { href: "/watch/", label: "Watch & write", icon: <WatchIcon /> },
  { href: "/search/", label: "Search", icon: <SearchIcon /> },
  { href: "/tags/", label: "Tags", icon: <TagsIcon /> },
];

// Notebooks come from the data layer in a later phase; empty until then.
const NOTEBOOKS: { name: string; count: number; href: string; paper: PaperId }[] = [];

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
      data-active={active ? "true" : undefined}
      className={`relative flex min-h-11 items-center gap-3 rounded-nav px-3 text-sm ${
        active ? "font-semibold text-text-strong" : "font-medium text-text-muted hover:bg-surface hover:text-text"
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
  const navRef = useRef<HTMLElement>(null);
  const active = [...NAV, { href: "/settings/" }].find((i) => isActive(pathname, i.href))?.href ?? "";
  const pill = useIndicator(navRef, active);

  return (
    <nav
      ref={navRef}
      aria-label="Main"
      className="relative hidden h-full w-[220px] shrink-0 flex-col gap-4 overflow-y-auto border-r border-border bg-bg px-3.5 py-5 tab:flex"
    >
      {/* One pill that slides to the active item (transform only). */}
      <span
        aria-hidden="true"
        data-testid="rail-pill"
        data-instant={pill.instant ? "" : undefined}
        className="m-slider pointer-events-none absolute left-0 top-0 rounded-nav bg-elevated"
        style={indicatorStyle(pill)}
      />
      <div className="flex items-center gap-2.5 px-1.5">
        <Logo />
        <span className="font-serif text-[22px] font-semibold">Inkbrain</span>
      </div>

      <Link
        href="/new/"
        className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-on-accent"
      >
        <PlusIcon size={16} />
        New note
      </Link>

      <div className="flex shrink-0 flex-col gap-0.5">
        {NAV.map((item) => (
          <NavLink key={item.href} item={item} pathname={pathname} />
        ))}
      </div>

      <div className="flex flex-col gap-0.5">
        <span className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
          Notebooks
        </span>
        {NOTEBOOKS.length === 0 && (
          <span className="px-3 py-2 text-[13px] text-text-muted">No notebooks yet</span>
        )}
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
