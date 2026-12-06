"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PageTitle } from "@/components/shell/Placeholder";
import { signOut, useAuth } from "@/lib/auth";

export default function SettingsPage() {
  const { status, user } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function handleSignOut() {
    setBusy(true);
    try {
      await signOut();
      router.replace("/sign-in/");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-[18px]">
      <PageTitle>Settings</PageTitle>
      <section
        aria-labelledby="account-title"
        className="flex max-w-xl flex-col gap-1 rounded-2xl border border-border-soft bg-surface px-[18px] py-4"
      >
        <h2 id="account-title" className="m-0 mb-1.5 font-serif text-lg font-semibold">
          Account
        </h2>
        {status === "signed-in" ? (
          <div className="flex items-center gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-xs text-text-muted">Signed in as</span>
              <span className="truncate text-sm font-medium">{user?.email ?? "Unknown email"}</span>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={busy}
              className="h-11 shrink-0 rounded-[10px] border border-[#2A2A2A] px-4 text-sm disabled:opacity-60"
            >
              Sign out
            </button>
          </div>
        ) : (
          <p className="min-h-11 py-3 text-sm text-text-muted">Not connected — notes stay on this device</p>
        )}
      </section>
      <p className="text-sm text-text-muted">More settings arrive with the features they control.</p>
    </div>
  );
}
