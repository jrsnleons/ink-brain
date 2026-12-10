"use client";

/**
 * Drop-in `<HwInput>` / `<HwTextarea>`: same props as `<input>` / `<textarea>`, plus handwriting.
 * A stylus tap opens a writing strip (no soft keyboard); a finger or mouse still focuses normally.
 * Recognised text goes in through the native value setter plus an 'input' event, so existing
 * `onChange` handlers and controlled values work unchanged.
 *
 *   <HwInput value={title} onChange={(e) => setTitle(e.target.value)} label="Title"
 *            className="w-full rounded-lg ..." wrapperClassName="flex-1" />
 *
 * Extra props: `label` (names the strip for screen readers; falls back to aria-label, placeholder, name),
 * `noHandwriting` (opt out), `wrapperClassName` (the element around the field, default "relative block w-full").
 * Never active for disabled/readOnly fields or input types password, email, url, hidden, file, checkbox, radio.
 */
import { forwardRef, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { InputHTMLAttributes, ReactNode, Ref, TextareaHTMLAttributes } from "react";
import { deleteWordBefore, insertAtLimited, setNativeValue } from "@/lib/handwriting/insert";
import { HandwritingStrip, type InsertResult } from "./HandwritingStrip";
import { markPenSeen, usePenSeen } from "./usePenSeen";

type El = HTMLInputElement | HTMLTextAreaElement;

const REFUSED_TYPES = new Set(["password", "email", "url", "hidden", "file", "checkbox", "radio", "range", "color", "date", "time", "datetime-local", "month", "week", "button", "submit", "reset", "image"]);
const PEN_GUARD_MS = 500;
const MIN_BUTTON_WIDTH = 140;

export interface HandwritingExtras {
  /** Opt out (sign-in forms etc.). */
  noHandwriting?: boolean;
  /** Names the writing strip: "Handwriting for <label>". */
  label?: string;
  /** Class for the element wrapping the field. Default "relative block w-full". */
  wrapperClassName?: string;
}

function mergeRefs<T>(...refs: Array<Ref<T> | undefined>) {
  return (node: T | null) => {
    for (const r of refs) {
      if (typeof r === "function") r(node);
      else if (r) (r as { current: T | null }).current = node;
    }
  };
}

const FINE = "(any-pointer: fine)";
function subscribeFine(cb: () => void) {
  const mq = window.matchMedia?.(FINE);
  mq?.addEventListener?.("change", cb);
  return () => mq?.removeEventListener?.("change", cb);
}
const fineNow = () => !!window.matchMedia?.(FINE).matches;
function useMergedRef<T extends El>(forwarded: Ref<T> | undefined, setEl: (n: El | null) => void) {
  return useMemo(() => mergeRefs<T>(forwarded, setEl as (n: T | null) => void), [forwarded, setEl]);
}

function useFinePointer(): boolean {
  return useSyncExternalStore(subscribeFine, fineNow, () => false);
}

interface Opts {
  multiline: boolean;
  enabled: boolean;
  label: string;
}

function useHandwriting({ multiline, enabled, label }: Opts) {
  const [el, setEl] = useState<El | null>(null);
  const [wrapper, setWrapper] = useState<HTMLDivElement | null>(null);
  const [openRaw, setOpen] = useState(false);
  const open = openRaw && enabled;
  const penSeen = usePenSeen();
  const fine = useFinePointer();
  const penDownAt = useRef(0);
  const caret = useRef<{ start: number; end: number } | null>(null);

  const close = useCallback(() => setOpen(false), []);

  const pos = (el: El) => {
    const c = caret.current;
    const len = el.value.length;
    return c && c.start <= len ? c : { start: len, end: len };
  };
  const apply = (el: El, value: string, at: number) => {
    setNativeValue(el, value, at);
    caret.current = { start: at, end: at };
  };

  const onInsert = useCallback((text: string): InsertResult => {
    if (!el) return;
    const p = pos(el);
    const r = insertAtLimited(el.value, p.start, p.end, text, el.maxLength);
    apply(el, r.value, r.caret);
    return r.trimmed ? { trimmed: true } : undefined;
  }, [el]);
  const onSpace = useCallback(() => {
    if (!el) return;
    const p = pos(el);
    if (p.start > 0 && !/\s/.test(el.value[p.start - 1])) {
      apply(el, el.value.slice(0, p.start) + " " + el.value.slice(p.end), p.start + 1);
    }
  }, [el]);
  const onBackspaceWord = useCallback(() => {
    if (!el) return;
    const p = pos(el);
    const r = deleteWordBefore(el.value, p.start);
    apply(el, r.value.slice(0, r.caret) + el.value.slice(p.end), r.caret);
  }, [el]);
  const onKeyboard = useCallback(() => {
    setOpen(false);
    if (!el) return;
    penDownAt.current = 0;
    el.focus();
    const c = pos(el);
    try {
      el.setSelectionRange(c.end, c.end);
    } catch {
      /* unsupported type */
    }
  }, [el]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<El>) => {
      if (e.pointerType === "pen") markPenSeen();
      if (!enabled || e.pointerType !== "pen") return;
      e.preventDefault();
      penDownAt.current = Date.now();
      // An autofocused field already has the soft keyboard up: drop focus (onBlur keeps the caret).
      if (document.activeElement === e.currentTarget) e.currentTarget.blur();
      setOpen(true);
    },
    [enabled],
  );
  const onMouseDown = useCallback(
    (e: React.MouseEvent<El>) => {
      if (enabled && Date.now() - penDownAt.current < PEN_GUARD_MS) e.preventDefault();
    },
    [enabled],
  );
  const onFocus = useCallback(
    (e: React.FocusEvent<El>) => {
      caret.current = null;
      if (!enabled) return;
      if (Date.now() - penDownAt.current < PEN_GUARD_MS) {
        e.currentTarget.blur(); // a stylus tap must not raise the soft keyboard
        return;
      }
      setOpen(false);
    },
    [enabled],
  );
  const onBlur = useCallback((e: React.FocusEvent<El>) => {
    try {
      caret.current = { start: e.currentTarget.selectionStart ?? 0, end: e.currentTarget.selectionEnd ?? 0 };
    } catch {
      caret.current = null;
    }
  }, []);

  // A field too narrow to spare 44px for the pen button (e.g. the phone note title) goes without one.
  const [wide, setWide] = useState(true);
  useEffect(() => {
    if (!wrapper || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWide(wrapper.clientWidth >= MIN_BUTTON_WIDTH));
    ro.observe(wrapper);
    return () => ro.disconnect();
  }, [wrapper]);
  const showButton = enabled && wide && (penSeen || fine);

  const penButton: ReactNode = showButton ? (
    <button
      type="button"
      aria-label={`Write ${label} with the pen`}
      aria-expanded={open}
      data-testid="hw-open"
      onClick={() => setOpen((o) => !o)}
      className={`absolute right-0 flex h-11 w-11 items-center justify-center text-[#9A9A9A] hover:text-[#A78BFA] ${
        multiline ? "top-0" : "top-1/2 -translate-y-1/2"
      }`}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
      </svg>
    </button>
  ) : null;

  const strip: ReactNode =
    open && enabled ? (
      <HandwritingStrip
        label={label}
        multiline={multiline}
        anchor={wrapper}
        onInsert={onInsert}
        onSpace={onSpace}
        onBackspaceWord={onBackspaceWord}
        onKeyboard={onKeyboard}
        onClose={close}
      />
    ) : null;

  return { setEl, setWrapper, onPointerDown, onMouseDown, onFocus, onBlur, penButton, strip, showButton };
}

function labelOf(label: string | undefined, p: { "aria-label"?: string; placeholder?: string; name?: string }): string {
  return label || p["aria-label"] || p.placeholder || p.name || "text field";
}

export type HwInputProps = InputHTMLAttributes<HTMLInputElement> & HandwritingExtras;

export const HwInput = forwardRef<HTMLInputElement, HwInputProps>(function HwInput(
  { noHandwriting, label, wrapperClassName, style, onPointerDown, onMouseDown, onFocus, onBlur, ...rest },
  ref,
) {
  const type = (rest.type ?? "text").toLowerCase();
  const enabled = !noHandwriting && !rest.disabled && !rest.readOnly && !REFUSED_TYPES.has(type);
  const { setEl, setWrapper, onPointerDown: hwDown, onMouseDown: hwMouse, onFocus: hwFocus, onBlur: hwBlur, penButton, strip, showButton } = useHandwriting({ multiline: false, enabled, label: labelOf(label, rest) });
  const merged = useMergedRef(ref, setEl);
  return (
    <div ref={setWrapper} className={wrapperClassName ?? "relative block w-full"}>
      <input
        {...rest}
        ref={merged}
        style={showButton ? { paddingRight: 44, ...style } : style}
        onPointerDown={(e) => {
          onPointerDown?.(e);
          hwDown(e);
        }}
        onMouseDown={(e) => {
          onMouseDown?.(e);
          hwMouse(e);
        }}
        onFocus={(e) => {
          onFocus?.(e);
          hwFocus(e);
        }}
        onBlur={(e) => {
          onBlur?.(e);
          hwBlur(e);
        }}
      />
      {penButton}
      {strip}
    </div>
  );
});

export type HwTextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & HandwritingExtras;

export const HwTextarea = forwardRef<HTMLTextAreaElement, HwTextareaProps>(function HwTextarea(
  { noHandwriting, label, wrapperClassName, style, onPointerDown, onMouseDown, onFocus, onBlur, ...rest },
  ref,
) {
  const enabled = !noHandwriting && !rest.disabled && !rest.readOnly;
  const { setEl, setWrapper, onPointerDown: hwDown, onMouseDown: hwMouse, onFocus: hwFocus, onBlur: hwBlur, penButton, strip, showButton } = useHandwriting({ multiline: true, enabled, label: labelOf(label, rest) });
  const merged = useMergedRef(ref, setEl);
  return (
    <div ref={setWrapper} className={wrapperClassName ?? "relative block w-full"}>
      <textarea
        {...rest}
        ref={merged}
        style={showButton ? { paddingRight: 44, ...style } : style}
        onPointerDown={(e) => {
          onPointerDown?.(e);
          hwDown(e);
        }}
        onMouseDown={(e) => {
          onMouseDown?.(e);
          hwMouse(e);
        }}
        onFocus={(e) => {
          onFocus?.(e);
          hwFocus(e);
        }}
        onBlur={(e) => {
          onBlur?.(e);
          hwBlur(e);
        }}
      />
      {penButton}
      {strip}
    </div>
  );
});
