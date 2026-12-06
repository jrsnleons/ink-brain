"use client";

import Link from "next/link";
import { useEffect } from "react";

export type ToastState = {
  id: number;
  kind: "progress" | "error" | "info";
  text: string;
  action?: { href: string; label: string };
};

/** Small black toast. Progress toasts stay until replaced; errors and info close themselves. */
export function Toast({ toast, onClose }: { toast: ToastState | null; onClose(): void }) {
  const id = toast?.id;
  const kind = toast?.kind;
  useEffect(() => {
    if (id === undefined || kind === "progress") return;
    const t = setTimeout(onClose, kind === "error" ? 9000 : 4500);
    return () => clearTimeout(t);
  }, [id, kind, onClose]);

  if (!toast) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-2 z-30 flex justify-center px-3">
      <div
        role={toast.kind === "error" ? "alert" : "status"}
        aria-live={toast.kind === "error" ? "assertive" : "polite"}
        data-testid="toast"
        className="pointer-events-auto flex max-w-full items-center gap-3 rounded-xl border border-[#262626] bg-black py-1.5 pl-4 pr-1.5 text-sm text-[#EDEDED] shadow-[0_8px_30px_rgba(0,0,0,0.8)]"
      >
        {toast.kind === "progress" && (
          <span
            aria-hidden="true"
            className="size-3.5 shrink-0 animate-spin rounded-full border-2 border-[#3A3A3A] border-t-accent"
          />
        )}
        <span className="min-w-0 py-2">{toast.text}</span>
        {toast.action && (
          <Link href={toast.action.href} className="flex h-11 shrink-0 items-center rounded-lg px-3 text-sm font-semibold text-accent hover:bg-[#141414]">
            {toast.action.label}
          </Link>
        )}
        {toast.kind !== "progress" && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Dismiss"
            className="flex size-11 shrink-0 items-center justify-center rounded-lg text-[#9A9A9A] hover:bg-[#141414] hover:text-white"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M7 7l10 10M17 7 7 17" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
