"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { isExpanded, toggleSidebar, useSidebarMode } from "@/lib/shell/sidebar";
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
  SidebarIcon,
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

type Tip = { label: string; top: number };

/**
 * One nav link. Between the `tab` and `rail` breakpoints the rail is a 72px icon strip, so the label is hidden
 * and the link keeps its accessible name through aria-label. A long press (touch or pen) or a hover shows the
 * label in a small bubble next to the icon.
 */
function NavLink({ item, pathname, onTip }: { item: NavItem; pathname: string; onTip(t: Tip | null): void }) {
  const active = isActive(pathname, item.href);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (hide.current) clearTimeout(hide.current);
    },
    [],
  );
  const show = (el: HTMLElement) => {
    // Only the icon rail needs the bubble: the labelled rail already shows the text.
    if (el.closest("nav")?.dataset.exp === "true") return;
    const r = el.getBoundingClientRect();
    onTip({ label: item.label, top: r.top + r.height / 2 });
  };
  return (
    <Link
      href={item.href}
      aria-label={item.label}
      aria-current={active ? "page" : undefined}
      data-active={active ? "true" : undefined}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse") return;
        longPressed.current = false;
        const el = e.currentTarget;
        clear();
        timer.current = setTimeout(() => {
          longPressed.current = true;
          show(el);
        }, 450);
      }}
      onPointerUp={() => {
        clear();
        if (longPressed.current) {
          if (hide.current) clearTimeout(hide.current);
          hide.current = setTimeout(() => onTip(null), 1200);
        }
      }}
      onPointerCancel={() => {
        clear();
        onTip(null);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") onTip(null);
        else clear();
      }}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") show(e.currentTarget);
      }}
      onContextMenu={(e) => {
        // Android fires a context menu on long press; the bubble replaces it.
        if (longPressed.current) e.preventDefault();
      }}
      onClick={(e) => {
        // A long press shows the label; it should not also navigate.
        if (longPressed.current) {
          e.preventDefault();
          longPressed.current = false;
        }
      }}
      className={`relative flex min-h-11 items-center justify-center gap-3 rounded-nav px-0 text-sm exp:justify-start exp:px-3 ${
        active ? "font-semibold text-text-strong" : "font-medium text-text-muted hover:bg-surface hover:text-text"
      }`}
    >
      {item.icon}
      <span className="hidden exp:inline">{item.label}</span>
    </Link>
  );
}

function subscribeWidth(fn: () => void): () => void {
  window.addEventListener("resize", fn);
  return () => window.removeEventListener("resize", fn);
}
const widthNow = () => window.innerWidth;

export function Rail() {
  const mode = useSidebarMode();
  const vw = useSyncExternalStore(subscribeWidth, widthNow, () => 0);
  const hidden = mode === "hidden";
  const expanded = isExpanded(mode, vw);
  const pathname = usePathname();
  const { status } = useAuth();
  const synced = status === "signed-in";
  const navRef = useRef<HTMLElement>(null);
  const active = [...NAV, { href: "/settings/" }].find((i) => isActive(pathname, i.href))?.href ?? "";
  const pill = useIndicator(navRef, active);
  const [tip, setTip] = useState<Tip | null>(null);

  return (
    <nav
      ref={navRef}
      aria-label="Main"
      data-exp={expanded ? "true" : "false"}
      data-hidden={hidden ? "true" : "false"}
      aria-hidden={hidden ? true : undefined}
      inert={hidden}
      className={`relative hidden h-full shrink-0 flex-col gap-4 overflow-y-auto overflow-x-hidden whitespace-nowrap border-border bg-bg py-5 transition-[width,opacity,padding] duration-[var(--dur-3)] ease-[var(--ease)] tab:flex ${
        hidden ? "w-0 border-r-0 px-0 opacity-0" : `border-r opacity-100 ${expanded ? "w-[220px] px-3.5" : "w-[72px] px-2"}`
      }`}
    >
      {/* One pill that slides to the active item (transform only). */}
      <span
        aria-hidden="true"
        data-testid="rail-pill"
        data-instant={pill.instant ? "" : undefined}
        className="m-slider pointer-events-none absolute left-0 top-0 rounded-nav bg-elevated"
        style={indicatorStyle(pill)}
      />
      <div className="flex flex-col items-center gap-2 exp:flex-row exp:gap-2.5 exp:px-1.5">
        <Logo />
        <span className="hidden font-serif text-[22px] font-semibold exp:inline">Inkbrain</span>
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label="Hide sidebar"
          title="Hide sidebar (Ctrl+\\)"
          aria-keyshortcuts="Control+\\ Meta+\\"
          data-testid="sidebar-hide"
          className="flex size-11 shrink-0 items-center justify-center rounded-nav text-text-muted hover:bg-surface hover:text-text exp:ml-auto"
        >
          <SidebarIcon />
        </button>
      </div>

      <Link
        href="/new/"
        aria-label="New note"
        title="New note"
        className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-on-accent"
      >
        <PlusIcon size={16} />
        <span className="hidden exp:inline">New note</span>
      </Link>

      <div className="flex shrink-0 flex-col gap-0.5">
        {NAV.map((item) => (
          <NavLink key={item.href} item={item} pathname={pathname} onTip={setTip} />
        ))}
      </div>

      <div className="hidden flex-col gap-0.5 exp:flex">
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
        <NavLink item={{ href: "/settings/", label: "Settings", icon: <SettingsIcon /> }} pathname={pathname} onTip={setTip} />
        <div
          className="flex items-center justify-center gap-2.5 rounded-xl border-border-soft py-2.5 exp:justify-start exp:border exp:px-3"
          role="status"
          aria-label={synced ? "Synced, locked to you" : "On this device only, not synced"}
          title={synced ? "Synced · locked to you" : "On this device only"}
        >
          {synced ? (
            <CheckIcon className="shrink-0 text-success" />
          ) : (
            <DeviceIcon className="shrink-0 text-[#7A7A7A]" />
          )}
          <div className="hidden flex-col gap-0.5 exp:flex">
            <span className="text-[13px]">{synced ? "Synced · locked to you" : "On this device only"}</span>
            <span className="text-xs text-text-muted">{synced ? "Tablet · phone · web" : "Not synced"}</span>
          </div>
        </div>
      </div>
      {tip && (
        <span
          role="tooltip"
          data-testid="rail-tip"
          className="pointer-events-none fixed left-[78px] z-50 -translate-y-1/2 whitespace-nowrap rounded-lg border border-border bg-elevated px-3 py-1.5 text-[13px] font-medium text-text-strong shadow-lg"
          style={{ top: tip.top }}
        >
          {tip.label}
        </span>
      )}
    </nav>
  );
}
