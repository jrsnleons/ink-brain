"use client";

import { HwInput } from "@/components/handwriting/HandwritingField";
import Link from "next/link";
import { useId, useState } from "react";
import type { PaperId } from "@/lib/paper";
import { PAPERS } from "@/lib/paper";
import { PrayersIcon } from "@/components/shell/icons";
import { CloseIcon } from "./noteIcons";
import { imeEnterGuard } from "@/lib/ime";

export type Tone = { fg: string; muted: string; accent: string; field: string; border: string; onAccent: string };

export const CHROME_TONE: Tone = {
  fg: "#EDEDED",
  muted: "#9A9A9A",
  accent: "#A78BFA",
  field: "#000000",
  border: "#262626",
  onAccent: "#0A0A0A",
};

export function paperTone(id: PaperId): Tone {
  const p = PAPERS[id];
  return { fg: p.ink, muted: p.ink + "AA", accent: p.accent, field: p.page, border: p.rule, onAccent: p.page };
}

/** Category (free text, with the categories already in use as quick picks) and a save button. */
export function PrayerTrackForm(props: {
  categories: string[];
  tone: Tone;
  onSubmit(category: string | null): void;
  onCancel(): void;
}) {
  const { categories, tone, onSubmit, onCancel } = props;
  const [value, setValue] = useState("");
  const id = useId();
  const clean = value.trim();
  return (
    <form
      aria-label="Track as prayer request"
      data-testid="prayer-form"
      onKeyDown={imeEnterGuard}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(clean || null);
      }}
      className="m-rise-in flex flex-col gap-2 rounded-xl border p-3"
      style={{ borderColor: tone.border, background: tone.field, color: tone.fg }}
    >
      <label htmlFor={id} className="text-xs font-medium" style={{ color: tone.muted }}>
        Who or what is it for? (optional)
      </label>
      <HwInput
        id={id}
        label="Prayer category"
        value={value}
        maxLength={40}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Family, School, Friends…"
        className="h-11 w-full rounded-[10px] border bg-transparent px-3 text-sm"
        style={{ borderColor: tone.border, color: tone.fg }}
      />
      {categories.length > 0 && (
        <div role="group" aria-label="Categories in use" className="flex flex-wrap gap-1.5">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={clean.toLowerCase() === c.toLowerCase()}
              onClick={() => setValue(c)}
              className="relative h-8 rounded-full border px-3 text-xs font-medium before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']"
              style={{
                borderColor: clean.toLowerCase() === c.toLowerCase() ? tone.accent : tone.border,
                color: clean.toLowerCase() === c.toLowerCase() ? tone.accent : tone.fg,
              }}
            >
              {c}
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="h-11 flex-1 rounded-[10px] border text-sm"
          style={{ borderColor: tone.border }}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="h-11 flex-1 rounded-[10px] text-sm font-semibold"
          style={{ background: tone.accent, color: tone.onAccent }}
        >
          Track prayer
        </button>
      </div>
    </form>
  );
}

/** Dashed chip "This sounds like a prayer request · Track it?" with an inline form. The AI only suggests. */
export function PrayerHint(props: {
  categories: string[];
  tone: Tone;
  onTrack(category: string | null): void;
  onDismiss(): void;
}) {
  const { categories, tone, onTrack, onDismiss } = props;
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2" data-testid="prayer-hint">
      <div className="flex items-center">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          title="Suggested by AI. Nothing is tracked until you say so"
          className="relative flex min-h-7 items-center gap-1.5 rounded-l-full border border-r-0 border-dashed py-1 pl-2.5 pr-2 text-left text-xs font-medium before:absolute before:-inset-y-2 before:inset-x-0 before:content-['']"
          style={{ borderColor: tone.accent, color: tone.accent }}
        >
          <PrayersIcon size={13} />
          <span>
            This sounds like a prayer request <span aria-hidden="true">·</span> Track it?
          </span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss prayer suggestion"
          className="relative flex h-7 w-7 items-center justify-center rounded-r-full border border-l-0 border-dashed before:absolute before:-inset-2 before:content-['']"
          style={{ borderColor: tone.accent, color: tone.accent }}
        >
          <CloseIcon size={12} />
        </button>
      </div>
      {open && (
        <PrayerTrackForm
          categories={categories}
          tone={tone}
          onCancel={() => setOpen(false)}
          onSubmit={(c) => {
            setOpen(false);
            onTrack(c);
          }}
        />
      )}
    </div>
  );
}

/** Small "Prayer" badge that links to the prayers list. */
export function PrayerBadge({ tone }: { tone: Tone }) {
  return (
    <Link
      href="/prayers/"
      aria-label="Tracked as a prayer request. Open Prayers"
      data-testid="prayer-badge"
      className="relative flex h-6 items-center gap-1 rounded-full border px-2 text-xs font-medium before:absolute before:-inset-y-2.5 before:inset-x-0 before:content-['']"
      style={{ borderColor: tone.accent, color: tone.accent }}
    >
      <PrayersIcon size={12} />
      Prayer
    </Link>
  );
}
