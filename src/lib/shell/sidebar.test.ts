import { describe, expect, it } from "vitest";
import { isExpanded, parseMode } from "./sidebar";

describe("sidebar mode", () => {
  it("parses stored values and falls back to auto", () => {
    expect(parseMode("hidden")).toBe("hidden");
    expect(parseMode("icons")).toBe("icons");
    expect(parseMode("nope")).toBe("auto");
    expect(parseMode(null)).toBe("auto");
  });
  it("auto is icons in portrait tablets and full from 1000px", () => {
    expect(isExpanded("auto", 800)).toBe(false);
    expect(isExpanded("auto", 1205)).toBe(true);
    expect(isExpanded("full", 800)).toBe(true);
    expect(isExpanded("icons", 1280)).toBe(false);
  });
});
