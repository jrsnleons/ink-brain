"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PageTitle } from "@/components/shell/Placeholder";
import { ConnectionSection } from "@/components/settings/ConnectionSection";
import { AppearanceSection } from "@/components/settings/AppearanceSection";
import { PenToolsSection } from "@/components/settings/PenToolsSection";
import { signOut, useAuth } from "@/lib/auth";
import { TRANSLATIONS } from "@/lib/bible/types";
import { DEFAULT_SETTINGS, getKnowledgeStore, getPrayerStore, type BibleTranslation, type Settings } from "@/lib/data";

function Switch(props: { label: string; hint: string; checked: boolean; disabled?: boolean; onChange(v: boolean): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked}
      disabled={props.disabled}
      onClick={() => props.onChange(!props.checked)}
      className="flex min-h-12 w-full items-center gap-3.5 py-1 text-left disabled:opacity-60"
    >
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium">{props.label}</span>
        <span className="text-xs leading-[17px] text-text-muted">{props.hint}</span>
      </span>
      <span
        aria-hidden="true"
        className={`m-chip flex h-[26px] w-11 shrink-0 items-center justify-start rounded-[13px] p-[3px] ${
          props.checked ? "bg-accent" : "bg-[#2A2A2A]"
        }`}
      >
        <span
          className="size-5 rounded-full bg-white"
          style={{ translate: props.checked ? "18px 0" : "0 0", transition: "translate var(--dur-2) var(--ease-pop)" }}
        />
      </span>
    </button>
  );
}

function AiSection({ signedIn }: { signedIn: boolean }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getKnowledgeStore()
      .getSettings()
      .then((s) => {
        if (!cancelled) setSettings(s);
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) {
          setSettings(DEFAULT_SETTINGS);
          setError("Could not load your settings");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function change(patch: Partial<Settings>) {
    const prev = settings ?? DEFAULT_SETTINGS;
    setSettings({ ...prev, ...patch });
    setError(null);
    getKnowledgeStore()
      .updateSettings(patch)
      .then(setSettings)
      .catch((err) => {
        console.error(err);
        setSettings(prev);
        setError("Could not save that setting");
      });
  }

  const s = settings ?? DEFAULT_SETTINGS;
  return (
    <section
      aria-labelledby="ai-title"
      className="flex flex-col gap-1 rounded-2xl border border-border-soft bg-surface px-[18px] py-4"
    >
      <h2 id="ai-title" className="m-0 mb-1.5 font-serif text-lg font-semibold">
        Handwriting AI
      </h2>
      <Switch
        label="Ask before AI reads journal pages"
        hint="Journal pages are private. Confirm each time before one is sent"
        checked={s.ask_before_ai_journal}
        disabled={settings === null}
        onChange={(v) => change({ ask_before_ai_journal: v })}
      />
      <Switch
        label="Read pages automatically"
        hint="Turns ink into text a few seconds after you stop writing"
        checked={s.auto_read}
        disabled={settings === null}
        onChange={(v) => change({ auto_read: v })}
      />
      <p className="m-0 pt-1 text-xs leading-[17px] text-text-muted">
        AI only suggests tags. Nothing is tagged or linked without you.
        {!signedIn && " Sign in to use handwriting reading."}
      </p>
      {error && (
        <p role="alert" className="m-0 pt-1 text-[13px] text-[#FF9B93]">
          {error}
        </p>
      )}
    </section>
  );
}

function BibleSection() {
  const [translation, setTranslation] = useState<BibleTranslation | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPrayerStore()
      .getBibleTranslation()
      .then((t) => {
        if (!cancelled) setTranslation(t);
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) setTranslation("NKJV");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function pick(t: BibleTranslation) {
    const prev = translation;
    setTranslation(t);
    setError(null);
    getPrayerStore()
      .setBibleTranslation(t)
      .catch((err) => {
        console.error(err);
        setTranslation(prev);
        setError("Could not save that setting");
      });
  }

  const current = TRANSLATIONS.find((t) => t.id === translation);
  return (
    <section
      aria-labelledby="bible-title"
      className="flex flex-col gap-2 rounded-2xl border border-border-soft bg-surface px-[18px] py-4"
    >
      <h2 id="bible-title" className="m-0 mb-1.5 font-serif text-lg font-semibold">
        Bible
      </h2>
      <div
        role="radiogroup"
        aria-label="Bible translation"
        className="flex gap-1 rounded-xl border border-border-soft bg-black p-1"
      >
        {TRANSLATIONS.map((t) => {
          const on = t.id === translation;
          return (
            <label
              key={t.id}
              className={`m-chip flex h-11 flex-1 cursor-pointer items-center justify-center rounded-lg text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${
                on ? "bg-[#1F1F1F] text-white" : "text-text-muted hover:text-white"
              }`}
            >
              <input
                type="radio"
                name="bible-translation"
                value={t.id}
                checked={on}
                disabled={translation === null}
                onChange={() => pick(t.id)}
                className="sr-only"
              />
              {t.id}
            </label>
          );
        })}
      </div>
      <p className="m-0 text-xs leading-[17px] text-text-muted" aria-live="polite">
        {current ? `${current.label}. ` : ""}Verse cards and the verse of the day use this translation.
      </p>
      <p className="m-0 text-xs leading-[17px] text-text-muted">Bible text from bolls.life</p>
      {error && (
        <p role="alert" className="m-0 pt-1 text-[13px] text-[#FF9B93]">
          {error}
        </p>
      )}
    </section>
  );
}

export default function SettingsPage() {
  const { status } = useAuth();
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
      <div className="grid items-start gap-4 @wide:grid-cols-2">
      <section
        aria-labelledby="account-title"
        className="flex flex-col gap-1 rounded-2xl border border-border-soft bg-surface px-[18px] py-4"
      >
        <h2 id="account-title" className="m-0 mb-1.5 font-serif text-lg font-semibold">
          Account
        </h2>
        {status === "signed-in" ? (
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1 text-sm font-medium">Signed in</span>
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
      <AiSection signedIn={status === "signed-in"} />
      <BibleSection />
      <AppearanceSection />
      <PenToolsSection />
      <ConnectionSection />
      </div>
      <p className="text-sm text-text-muted">More settings arrive with the features they control.</p>
    </div>
  );
}
