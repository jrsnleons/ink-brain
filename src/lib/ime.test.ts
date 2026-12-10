import { describe, expect, it, vi } from "vitest";
import { imeEnterGuard, isComposingKey } from "./ime";

describe("isComposingKey (K-1, K-2)", () => {
  it("is true while composing, or for keyCode 229 (Safari after compositionend)", () => {
    expect(isComposingKey({ nativeEvent: { isComposing: true } })).toBe(true);
    expect(isComposingKey({ keyCode: 229, nativeEvent: { isComposing: false } })).toBe(true);
    expect(isComposingKey({ nativeEvent: { keyCode: 229 } })).toBe(true);
  });
  it("is false for an ordinary key", () => {
    expect(isComposingKey({ keyCode: 13, nativeEvent: { isComposing: false } })).toBe(false);
    expect(isComposingKey({})).toBe(false);
  });
});

describe("imeEnterGuard", () => {
  it("stops an Enter that confirms a composition from submitting a form", () => {
    const preventDefault = vi.fn();
    imeEnterGuard({ key: "Enter", keyCode: 229, nativeEvent: { isComposing: true }, preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);
  });
  it("lets a normal Enter through, and other keys during composition", () => {
    const preventDefault = vi.fn();
    imeEnterGuard({ key: "Enter", keyCode: 13, nativeEvent: { isComposing: false }, preventDefault });
    imeEnterGuard({ key: "a", keyCode: 229, nativeEvent: { isComposing: true }, preventDefault });
    expect(preventDefault).not.toHaveBeenCalled();
  });
});
