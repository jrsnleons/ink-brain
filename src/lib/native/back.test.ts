import { describe, expect, it } from "vitest";
import { backAction } from "./back";

describe("backAction", () => {
  it("does nothing when a UI layer handled it", () => {
    expect(backAction({ handled: true, pathname: "/note/", canGoBack: true })).toBe("none");
  });
  it("goes back in history away from home", () => {
    expect(backAction({ handled: false, pathname: "/note/", canGoBack: true })).toBe("history");
  });
  it("minimises on the home route", () => {
    expect(backAction({ handled: false, pathname: "/", canGoBack: true })).toBe("minimize");
  });
  it("minimises when there is no history", () => {
    expect(backAction({ handled: false, pathname: "/journal/", canGoBack: false })).toBe("minimize");
  });
});
