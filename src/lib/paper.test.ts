import { describe, expect, it } from "vitest";
import { PAPERS, PATTERNS } from "./paper";

describe("paper tokens", () => {
  it("defines three papers and four patterns", () => {
    expect(Object.keys(PAPERS)).toEqual(["sepia", "white", "black"]);
    expect(PATTERNS.map((p) => p.id)).toEqual(["lined", "dotted", "grid", "blank"]);
  });
});
