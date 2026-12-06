"use client";

import { HwInput } from "@/components/handwriting/HandwritingField";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Logo } from "@/components/shell/icons";
import { isSupabaseConfigured, signInWithOwnerPassword, useAuth } from "@/lib/auth";

const inputClass =
  "h-11 w-full rounded-[10px] border border-border-strong bg-bg px-3.5 text-[15px] text-text placeholder:text-[#6A6A6A]";

export default function SignInPage() {
  const router = useRouter();
  const { status } = useAuth();
  const configured = isSupabaseConfigured();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === "signed-in") router.replace("/");
  }, [status, router]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await signInWithOwnerPassword(password);
      if (err) setError(err);
      else router.replace("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh w-full items-center justify-center bg-bg px-4 py-10">
      <div className="flex w-full max-w-[400px] flex-col gap-5 rounded-[20px] border border-border-strong bg-surface p-6">
        <div className="flex items-center gap-2.5">
          <Logo />
          <span className="font-serif text-[22px] font-semibold">Inkbrain</span>
        </div>

        {!configured ? (
          <>
            <p role="status" className="text-sm leading-[21px] text-text-muted">
              Sync isn&apos;t set up yet. You can use Inkbrain on this device.
            </p>
            <Link
              href="/"
              className="flex h-11 items-center justify-center rounded-xl bg-accent text-sm font-semibold text-on-accent"
            >
              Continue
            </Link>
          </>
        ) : (
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <h1 className="m-0 font-serif text-[28px] font-medium">Welcome back</h1>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="password" className="text-[13px] text-text-muted">
                Password
              </label>
              <HwInput
                noHandwriting
                autoFocus
                id="password"
                type="password"
                name="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
              />
            </div>

            {error && (
              <p role="alert" className="text-[13px] text-[#F5A3A3]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="h-11 rounded-xl bg-accent text-sm font-semibold text-on-accent disabled:opacity-60"
            >
              Unlock
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
