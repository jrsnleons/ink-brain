import { describe, expect, it } from "vitest";
import { PAGE_GAP, columnHeight, pageHeightAt, pageIndexAtY, pageTops } from "./layout";

describe("page column layout", () => {
  it("stacks default pages with a gap", () => {
    expect(pageTops(undefined, 3)).toEqual([0, 1414 + PAGE_GAP, 2 * (1414 + PAGE_GAP)]);
    expect(columnHeight(undefined, 2)).toBe(2 * 1414 + PAGE_GAP);
  });
  it("lets one page be tall", () => {
    expect(pageHeightAt([4242], 0)).toBe(4242);
    expect(pageHeightAt([4242], 1)).toBe(1414);
    expect(columnHeight([4242], 1)).toBe(4242);
    expect(pageTops([4242, 1414], 2)[1]).toBe(4242 + PAGE_GAP);
  });
  it("finds the page at a y", () => {
    const tops = pageTops([4242, 1414], 2);
    expect(pageIndexAtY(tops, -100)).toBe(-1);
    expect(pageIndexAtY(tops, 4000)).toBe(0);
    expect(pageIndexAtY(tops, tops[1])).toBe(1);
  });
});
