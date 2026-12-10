// IME composition: while a composition is active (or just ended in Safari, which reports keyCode 229),
// Enter / Tab / arrows belong to the input method, not to the app.

type KeyLike = { keyCode?: number; nativeEvent?: { isComposing?: boolean; keyCode?: number } };

/** True when the key event belongs to an IME composition. */
export function isComposingKey(e: KeyLike): boolean {
  return !!e.nativeEvent?.isComposing || e.keyCode === 229 || e.nativeEvent?.keyCode === 229;
}

/** `onKeyDown` for a <form>: stops an Enter that confirms a composition from submitting it. */
export function imeEnterGuard(e: KeyLike & { key: string; preventDefault(): void }): void {
  if (e.key === "Enter" && isComposingKey(e)) e.preventDefault();
}
