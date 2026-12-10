import { describe, expect, it } from "vitest";
import { TapRecognizer, type TapOptions } from "./tapGestures";

const ON: TapOptions = { multiFinger: true, doubleTap: true, penOnly: true };

/** Put `n` fingers down together at t, lift them at t + dur. Returns what the last lift said. */
function tap(r: TapRecognizer, n: number, t: number, dur = 100, opts: TapOptions = ON, at: [number, number] = [100, 100]) {
  for (let i = 0; i < n; i++) r.down(i + 1, at[0] + i * 40, at[1], t + i * 5);
  let out = null;
  for (let i = 0; i < n; i++) out = r.up(i + 1, at[0] + i * 40, at[1], t + dur + i * 5, opts);
  return out;
}

describe("multi-finger taps", () => {
  it("two fingers undo, three redo", () => {
    const r = new TapRecognizer();
    expect(tap(r, 2, 0)).toBe("undo");
    expect(tap(r, 3, 1000)).toBe("redo");
  });

  it("four fingers do nothing, one finger alone does nothing", () => {
    const r = new TapRecognizer();
    expect(tap(r, 4, 0)).toBeNull();
    expect(tap(r, 1, 1000)).toBeNull();
  });

  it("is slow: a touch held longer than 250 ms is not a tap", () => {
    const r = new TapRecognizer();
    expect(tap(r, 2, 0, 240)).toBe("undo");
    expect(tap(r, 2, 1000, 400)).toBeNull();
  });

  it("a finger that arrives late does not make a tap", () => {
    const r = new TapRecognizer();
    r.down(1, 10, 10, 0);
    r.down(2, 60, 10, 300);
    expect(r.up(1, 10, 10, 340, ON)).toBeNull();
    expect(r.up(2, 60, 10, 360, ON)).toBeNull();
  });

  it("moving a finger 10 px or more cancels it (pan or pinch)", () => {
    const r = new TapRecognizer();
    r.down(1, 100, 100, 0);
    r.down(2, 200, 100, 0);
    r.move(1, 100, 110);
    expect(r.up(1, 100, 110, 80, ON)).toBeNull();
    expect(r.up(2, 200, 100, 90, ON)).toBeNull();

    r.down(1, 100, 100, 1000);
    r.down(2, 200, 100, 1000);
    r.move(2, 215, 100);
    r.up(1, 100, 100, 1050, ON);
    expect(r.up(2, 215, 100, 1060, ON)).toBeNull();
  });

  it("a small wobble under 10 px still counts", () => {
    const r = new TapRecognizer();
    r.down(1, 100, 100, 0);
    r.down(2, 200, 100, 0);
    r.move(1, 104, 103);
    r.up(1, 104, 103, 80, ON);
    expect(r.up(2, 200, 100, 90, ON)).toBe("undo");
  });

  it("a real pinch (fingers spread) never undoes", () => {
    const r = new TapRecognizer();
    r.down(1, 300, 300, 0);
    r.down(2, 400, 300, 0);
    for (let s = 1; s <= 10; s++) {
      r.move(1, 300 - s * 6, 300);
      r.move(2, 400 + s * 6, 300);
    }
    r.up(1, 240, 300, 200, ON);
    expect(r.up(2, 460, 300, 205, ON)).toBeNull();
  });

  it("taint() (a stroke or a view move) cancels the tap", () => {
    const r = new TapRecognizer();
    r.down(1, 10, 10, 0);
    r.down(2, 50, 10, 0);
    r.taint();
    r.up(1, 10, 10, 50, ON);
    expect(r.up(2, 50, 10, 60, ON)).toBeNull();
    // And the next touch starts clean.
    expect(tap(r, 2, 2000)).toBe("undo");
  });

  it("pointercancel forgets the touches", () => {
    const r = new TapRecognizer();
    r.down(1, 10, 10, 0);
    r.down(2, 50, 10, 0);
    r.cancel();
    expect(r.count).toBe(0);
    expect(r.up(1, 10, 10, 50, ON)).toBeNull();
  });

  it("only fires when the last finger lifts", () => {
    const r = new TapRecognizer();
    r.down(1, 10, 10, 0);
    r.down(2, 50, 10, 0);
    expect(r.up(1, 10, 10, 50, ON)).toBeNull();
    expect(r.up(2, 50, 10, 60, ON)).toBe("undo");
  });

  it("respects the multi-finger setting", () => {
    const r = new TapRecognizer();
    expect(tap(r, 2, 0, 100, { ...ON, multiFinger: false })).toBeNull();
    expect(tap(r, 3, 1000, 100, { ...ON, multiFinger: false })).toBeNull();
  });

  it("works with Pen only off (two fingers are never writing)", () => {
    const r = new TapRecognizer();
    expect(tap(r, 2, 0, 100, { ...ON, penOnly: false })).toBe("undo");
  });
});

describe("one-finger double-tap", () => {
  it("undoes on the second tap when Pen only is on", () => {
    const r = new TapRecognizer();
    expect(tap(r, 1, 0, 80)).toBeNull();
    expect(tap(r, 1, 200, 80)).toBe("undo");
  });

  it("does nothing with Pen only off (fingers draw)", () => {
    const r = new TapRecognizer();
    const off = { ...ON, penOnly: false };
    tap(r, 1, 0, 80, off);
    expect(tap(r, 1, 200, 80, off)).toBeNull();
  });

  it("does nothing when the setting is off", () => {
    const r = new TapRecognizer();
    const off = { ...ON, doubleTap: false };
    tap(r, 1, 0, 80, off);
    expect(tap(r, 1, 200, 80, off)).toBeNull();
  });

  it("needs the second tap within 300 ms of the first lifting", () => {
    const r = new TapRecognizer();
    tap(r, 1, 0, 80); // up at 80
    expect(tap(r, 1, 80 + 301, 60)).toBeNull();
    // That late tap becomes the new first tap.
    expect(tap(r, 1, 80 + 301 + 60 + 150, 60)).toBe("undo");
    const r2 = new TapRecognizer();
    tap(r2, 1, 0, 80);
    expect(tap(r2, 1, 80 + 300, 60)).toBe("undo");
  });

  it("needs the taps within 24 px of each other", () => {
    const r = new TapRecognizer();
    tap(r, 1, 0, 60, ON, [100, 100]);
    expect(tap(r, 1, 150, 60, ON, [100 + 25, 100])).toBeNull();
    const r2 = new TapRecognizer();
    tap(r2, 1, 0, 60, ON, [100, 100]);
    expect(tap(r2, 1, 150, 60, ON, [100 + 24, 100])).toBe("undo");
  });

  it("a pan (a finger that moved) in between cancels the pair", () => {
    const r = new TapRecognizer();
    tap(r, 1, 0, 60);
    r.down(1, 100, 100, 150);
    r.move(1, 100, 160);
    r.up(1, 100, 160, 200, ON);
    expect(tap(r, 1, 260, 60)).toBeNull();
  });

  it("a first tap that was really a pan does not start a pair", () => {
    const r = new TapRecognizer();
    r.down(1, 100, 100, 0);
    r.move(1, 100, 180);
    expect(r.up(1, 100, 180, 100, ON)).toBeNull();
    expect(tap(r, 1, 150, 60, ON, [100, 180])).toBeNull();
  });

  it("a slow press is not a tap", () => {
    const r = new TapRecognizer();
    tap(r, 1, 0, 400);
    expect(tap(r, 1, 500, 60)).toBeNull();
  });

  it("a third tap starts a new pair instead of undoing again", () => {
    const r = new TapRecognizer();
    tap(r, 1, 0, 60);
    expect(tap(r, 1, 150, 60)).toBe("undo");
    expect(tap(r, 1, 300, 60)).toBeNull();
    expect(tap(r, 1, 450, 60)).toBe("undo");
  });

  it("a two-finger tap between two taps breaks the pair", () => {
    const r = new TapRecognizer();
    tap(r, 1, 0, 60);
    expect(tap(r, 2, 100, 60)).toBe("undo");
    expect(tap(r, 1, 250, 60)).toBeNull();
  });
});
