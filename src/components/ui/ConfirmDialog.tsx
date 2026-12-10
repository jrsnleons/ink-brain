"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useExit } from "@/lib/motion";
import { useFocusTrap } from "./useFocusTrap";

/** Modal confirm box on the black chrome. Optional "Don't ask again" checkbox. */
export function ConfirmDialog(props: {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  dontAskLabel?: string;
  onConfirm(dontAsk: boolean): void;
  onCancel(): void;
}) {
  const { title, body, confirmLabel, cancelLabel = "Cancel", destructive, dontAskLabel } = props;
  const { closing, exit } = useExit();
  const onCancel = () => exit(props.onCancel);
  const onConfirm = (v: boolean) => exit(() => props.onConfirm(v));
  const ref = useRef<HTMLDivElement>(null);
  const [dontAsk, setDontAsk] = useState(false);
  const titleId = useId();
  useFocusTrap(ref, true, onCancel);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="m-backdrop absolute inset-0 bg-black/70" aria-hidden="true" data-closing={closing ? "" : undefined} onClick={onCancel} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-closing={closing ? "" : undefined}
        className="m-dialog relative flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-[#262626] bg-[#0A0A0A] p-5 shadow-[0_16px_50px_rgba(0,0,0,0.9)]"
      >
        <h2 id={titleId} className="m-0 font-serif text-lg font-semibold">
          {title}
        </h2>
        {body && <div className="text-sm leading-5 text-[#CFCFCF]">{body}</div>}
        {dontAskLabel && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-[#CFCFCF]">
            <input
              type="checkbox"
              checked={dontAsk}
              onChange={(e) => setDontAsk(e.target.checked)}
              className="size-5 shrink-0 accent-[#A78BFA]"
            />
            {dontAskLabel}
          </label>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-11 flex-1 rounded-[10px] border border-[#2A2A2A] text-sm hover:bg-[#141414]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            data-autofocus
            onClick={() => onConfirm(dontAsk)}
            className={`h-11 flex-1 rounded-[10px] text-sm font-semibold ${
              destructive ? "bg-[#F87171] text-[#0A0A0A]" : "bg-accent text-on-accent"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
