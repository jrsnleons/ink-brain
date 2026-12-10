"use client";

import { CloseIcon, LinkIcon } from "@/components/note/noteIcons";
import { normTitle } from "@/lib/links/parse";

/** Extends a small chip's touch target to 44px without changing how it looks. */
const HIT = "relative before:absolute before:-inset-x-1 before:-inset-y-2 before:content-['']";

/**
 * "Link to “Title”?" chips for titles the writer marked with [[double brackets]]. Nothing is saved until the
 * user taps the chip; the x dismisses it. A title with no note yet offers to create one.
 */
export function LinkSuggestions(props: {
  titles: string[];
  exists(title: string): boolean;
  onAccept(title: string): void;
  onDismiss(title: string): void;
  accent: string;
  fg?: string;
}) {
  if (props.titles.length === 0) return null;
  return (
    <ul aria-label="Suggested links" data-testid="suggested-links" className="m-0 flex list-none flex-wrap items-center gap-x-1.5 gap-y-3 p-0 pb-1 pt-1">
      {props.titles.map((t) => {
        const known = props.exists(t);
        return (
          <li key={normTitle(t)} className="flex items-center" data-testid="link-suggestion">
            <button
              type="button"
              onClick={() => props.onAccept(t)}
              aria-label={known ? `Link to ${t}` : `Create note ${t} and link to it`}
              title="Suggested by AI from your handwriting. Tap to add"
              className={`${HIT} flex h-7 items-center gap-1.5 rounded-l-full border border-r-0 border-dashed pl-2 pr-1.5 text-xs font-medium`}
              style={{ borderColor: props.accent, color: props.accent }}
            >
              <LinkIcon size={13} />
              {known ? <>Link to “{t}”?</> : <>Create note “{t}” and link?</>}
            </button>
            <button
              type="button"
              onClick={() => props.onDismiss(t)}
              aria-label={`Dismiss link suggestion ${t}`}
              className={`${HIT} flex h-7 w-7 items-center justify-center rounded-r-full border border-l-0 border-dashed`}
              style={{ borderColor: props.accent, color: props.fg ?? props.accent }}
            >
              <CloseIcon size={12} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
