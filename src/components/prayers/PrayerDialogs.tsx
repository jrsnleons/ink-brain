"use client";

import { HwInput, HwTextarea } from "@/components/handwriting/HandwritingField";
import { useId, useRef, useState, type ReactNode } from "react";
import { useFocusTrap } from "@/components/ui/useFocusTrap";
import { useExit } from "@/lib/motion";

function Modal({ title, onClose, closing, children }: { title: string; onClose(): void; closing: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(ref, true, onClose);
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="m-backdrop absolute inset-0 bg-black/70" aria-hidden="true" data-closing={closing ? "" : undefined} onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-closing={closing ? "" : undefined}
        className="m-modal relative flex max-h-[90dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-2xl border border-[#262626] bg-[#0A0A0A] p-5 pb-[calc(20px+env(safe-area-inset-bottom))] shadow-[0_16px_50px_rgba(0,0,0,0.9)] sm:rounded-2xl sm:pb-5"
      >
        <h2 id={titleId} className="m-0 font-serif text-lg font-semibold">
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}

const field =
  "w-full rounded-[10px] border border-[#262626] bg-black px-3.5 text-sm text-[#EDEDED] placeholder:text-[#6B6B6B]";

function Actions({ onCancel, confirm, disabled }: { onCancel(): void; confirm: string; disabled?: boolean }) {
  return (
    <div className="flex gap-2 pt-1">
      <button type="button" onClick={onCancel} className="h-11 flex-1 rounded-[10px] border border-[#2A2A2A] text-sm hover:bg-[#141414]">
        Cancel
      </button>
      <button
        type="submit"
        disabled={disabled}
        className="h-11 flex-1 rounded-[10px] bg-accent text-sm font-semibold text-on-accent disabled:opacity-50"
      >
        {confirm}
      </button>
    </div>
  );
}

/** "Mark answered" with an optional note about how God answered. */
export function AnsweredDialog({
  prayerText,
  onSave: save,
  onClose: close,
}: {
  prayerText: string;
  onSave(note: string | null): void;
  onClose(): void;
}) {
  const [note, setNote] = useState("");
  const id = useId();
  const { closing, exit } = useExit();
  const onClose = () => exit(close);
  const onSave = (n: string | null) => exit(() => save(n));
  return (
    <Modal title="Mark as answered" onClose={onClose} closing={closing}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(note.trim() || null);
        }}
      >
        <p className="m-0 line-clamp-3 text-sm text-[#BDBDBD]">{prayerText}</p>
        <label htmlFor={id} className="text-xs font-medium text-[#9A9A9A]">
          How did God answer? (optional)
        </label>
        <HwTextarea
          id={id}
          label="How God answered"
          data-autofocus
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={4}
          placeholder="He got the offer on Friday. Thank You, Lord."
          className={`${field} resize-none py-2.5 leading-5`}
        />
        <Actions onCancel={onClose} confirm="Mark answered" />
      </form>
    </Modal>
  );
}

/** Add a new prayer, or edit the text and category of an existing one. */
export function PrayerEditDialog({
  mode,
  initial,
  categories,
  onSave: save,
  onClose: close,
}: {
  mode: "add" | "edit";
  initial?: { text: string; category: string | null };
  categories: string[];
  onSave(v: { text: string; category: string | null }): void;
  onClose(): void;
}) {
  const [text, setText] = useState(initial?.text ?? "");
  const [category, setCategory] = useState(initial?.category ?? "");
  const textId = useId();
  const catId = useId();
  const clean = category.trim();
  const { closing, exit } = useExit();
  const onClose = () => exit(close);
  const onSave = (v: { text: string; category: string | null }) => exit(() => save(v));
  return (
    <Modal title={mode === "add" ? "New prayer request" : "Edit prayer"} onClose={onClose} closing={closing}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          onSave({ text: text.trim(), category: clean || null });
        }}
      >
        <label htmlFor={textId} className="text-xs font-medium text-[#9A9A9A]">
          Prayer request
        </label>
        <HwTextarea
          id={textId}
          label="Prayer request"
          data-autofocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          placeholder="Who or what are you praying for?"
          className={`${field} resize-none py-2.5 leading-5`}
        />
        <label htmlFor={catId} className="text-xs font-medium text-[#9A9A9A]">
          Category (optional)
        </label>
        <HwInput
          id={catId}
          label="Category"
          value={category}
          maxLength={40}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="Family, School, Friends…"
          className={`${field} h-11`}
        />
        {categories.length > 0 && (
          <div role="group" aria-label="Categories in use" className="flex flex-wrap gap-1.5">
            {categories.map((c) => {
              const on = clean.toLowerCase() === c.toLowerCase();
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setCategory(c)}
                  className={`relative h-8 rounded-full border px-3 text-xs font-medium before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-[''] ${
                    on ? "border-accent text-accent" : "border-[#262626] text-[#D6D6D6]"
                  }`}
                >
                  {c}
                </button>
              );
            })}
          </div>
        )}
        <Actions onCancel={onClose} confirm={mode === "add" ? "Add prayer" : "Save"} disabled={!text.trim()} />
      </form>
    </Modal>
  );
}
