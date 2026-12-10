"use client";

import { useRef, type ReactNode } from "react";
import { indicatorStyle, useIndicator } from "./useIndicator";

export type SegmentedOption<T extends string> = { id: T; label: ReactNode; ariaLabel?: string };

/**
 * A segmented control whose highlight is one pill that slides between options
 * (transform only). `mode="pressed"` renders a button group with aria-pressed;
 * `mode="tab"` renders a tablist. Colours come from the class props so the
 * same control fits the prayers filter, the search tabs and the Ink/Text toggle.
 */
export function Segmented<T extends string>(props: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange(id: T): void;
  label: string;
  mode?: "pressed" | "tab";
  /** Container classes (border, padding, layout). */
  className?: string;
  /** Classes shared by every button (size, padding, text size). */
  buttonClassName?: string;
  activeClassName?: string;
  inactiveClassName?: string;
  /** The sliding pill (background, radius). */
  thumbClassName?: string;
}) {
  const {
    options,
    value,
    onChange,
    label,
    mode = "pressed",
    className = "",
    buttonClassName = "",
    activeClassName = "text-white",
    inactiveClassName = "text-[#9A9A9A] hover:text-white",
    thumbClassName = "rounded-lg bg-[#1C1C1C]",
  } = props;
  const ref = useRef<HTMLDivElement>(null);
  const thumb = useIndicator(ref, value);
  return (
    <div ref={ref} role={mode === "tab" ? "tablist" : "group"} aria-label={label} className={`relative ${className}`}>
      <span
        aria-hidden="true"
        data-testid="segmented-thumb"
        data-instant={thumb.instant ? "" : undefined}
        className={`m-slider pointer-events-none absolute left-0 top-0 ${thumbClassName}`}
        style={indicatorStyle(thumb)}
      />
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role={mode === "tab" ? "tab" : undefined}
            aria-selected={mode === "tab" ? on : undefined}
            aria-pressed={mode === "pressed" ? on : undefined}
            aria-label={o.ariaLabel}
            data-active={on ? "true" : undefined}
            onClick={() => onChange(o.id)}
            className={`relative ${buttonClassName} ${on ? activeClassName : inactiveClassName}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
