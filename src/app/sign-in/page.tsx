"use client";

import { HwInput } from "@/components/handwriting/HandwritingField";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Logo } from "@/components/shell/icons";
import { isSupabaseConfigured, sendMagicLink, signInWithPassword, signUpWithPassword, useAuth } from "@/lib/auth";

const inputClass =
  "h-11 w-full rounded-[10px] border border-border-strong bg-bg px-3.5 text-[15px] text-text placeholder:text-[#6A6A6A]";

export default function SignInPage() {
  const router = useRouter();
  const { status } = useAuth();
  const configured = isSupabaseConfigured();
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (status === "signed-in") router.replace("/");
  }, [status, router]);

  async function run(fn: () => Promise<{ error: string | null }>, success?: string) {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const { error: err } = await fn();
      if (err) setError(err);
      else if (success) setInfo(success);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fn = mode === "sign-in" ? signInWithPassword : signUpWithPassword;
    void run(() => fn(email, password), mode === "sign-up" ? "Check your email to confirm your account." : undefined);
  }

  function onMagicLink() {
    if (!email) {
      setError("Enter your email first.");
      return;
    }
    void run(() => sendMagicLink(email), "Magic link sent. Check your email.");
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
          <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate={false}>
            <h1 className="m-0 font-serif text-[28px] font-medium">
              {mode === "sign-in" ? "Sign in" : "Create account"}
            </h1>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="email" className="text-[13px] text-text-muted">
                Email
              </label>
              <HwInput
                noHandwriting
                id="email"
                type="email"
                name="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="password" className="text-[13px] text-text-muted">
                Password
              </label>
              <HwInput
                noHandwriting
                id="password"
                type="password"
                name="password"
                autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
                required
                minLength={mode === "sign-up" ? 8 : undefined}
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
            {info && (
              <p role="status" className="text-[13px] text-success">
                {info}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="h-11 rounded-xl bg-accent text-sm font-semibold text-on-accent disabled:opacity-60"
            >
              {mode === "sign-in" ? "Sign in" : "Create account"}
            </button>
            <button
              type="button"
              onClick={onMagicLink}
              disabled={busy}
              className="h-11 rounded-xl border border-border-strong text-sm font-medium disabled:opacity-60"
            >
              Email me a magic link
            </button>
            <button
              type="button"
              onClick={() => {
                setMode(mode === "sign-in" ? "sign-up" : "sign-in");
                setError(null);
                setInfo(null);
              }}
              className="min-h-11 text-[13px] text-[#C4B5FD]"
            >
              {mode === "sign-in" ? "New here? Create account" : "Already have an account? Sign in"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
