// Text editing helpers for pen input into an <input>/<textarea>. No DOM types needed, so they are unit tested.

export interface Edit {
  value: string;
  /** Caret position after the edit. */
  caret: number;
}

const isSpace = (c: string | undefined) => c !== undefined && /\s/.test(c);

/** Insert `text` replacing [start, end), adding a space on either side only when it would otherwise glue words. */
export function insertAt(value: string, start: number, end: number, text: string): Edit {
  const s = Math.max(0, Math.min(start, value.length));
  const e = Math.max(s, Math.min(end, value.length));
  const clean = text.trim();
  if (!clean) return { value, caret: s };
  const before = value.slice(0, s);
  const after = value.slice(e);
  const lead = before && !isSpace(before[before.length - 1]) ? " " : "";
  const tail = after && !isSpace(after[0]) ? " " : "";
  const inserted = lead + clean + tail;
  return { value: before + inserted + after, caret: before.length + lead.length + clean.length + (tail ? 1 : 0) };
}

/** Delete the word (and the whitespace before the caret) just before the caret. */
export function deleteWordBefore(value: string, caret: number): Edit {
  const c = Math.max(0, Math.min(caret, value.length));
  let i = c;
  while (i > 0 && isSpace(value[i - 1])) i--;
  while (i > 0 && !isSpace(value[i - 1])) i--;
  return { value: value.slice(0, i) + value.slice(c), caret: i };
}

export interface ValueTarget {
  value: string;
  dispatchEvent(e: Event): boolean;
  setSelectionRange?(start: number, end: number): void;
}

/**
 * Set the value the way a user edit would, so React controlled inputs (and any native listener)
 * see an 'input' event: use the prototype's value setter, which React's own value tracker bypasses.
 */
export function setNativeValue(el: ValueTarget, value: string, caret?: number): void {
  let proto: object | null = Object.getPrototypeOf(el);
  let setter: ((v: string) => void) | undefined;
  while (proto && !setter) {
    setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    proto = Object.getPrototypeOf(proto);
  }
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  if (caret !== undefined) {
    try {
      el.setSelectionRange?.(caret, caret);
    } catch {
      /* input types without selection support */
    }
  }
}
