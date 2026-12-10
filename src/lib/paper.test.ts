import { describe, expect, it } from "vitest";
import { PAPERS, PATTERNS, effectivePattern } from "./paper";

describe("paper tokens", () => {
  it("defines three papers and three pickable patterns (no lined)", () => {
    expect(Object.keys(PAPERS)).toEqual(["sepia", "white", "black"]);
    expect(PATTERNS.map((p) => p.id)).toEqual(["dotted", "grid", "blank"]);
  });
  it("draws stored lined notes as dotted and leaves the rest alone", () => {
    expect(effectivePattern("lined")).toBe("dotted");
    expect(effectivePattern("dotted")).toBe("dotted");
    expect(effectivePattern("grid")).toBe("grid");
    expect(effectivePattern("blank")).toBe("blank");
  });
});
