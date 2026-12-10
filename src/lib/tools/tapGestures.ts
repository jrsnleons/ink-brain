// Tap gestures for undo and redo, as pure logic (no DOM). Feed it the touch pointers of a surface and it says
// when a tap gesture happened.
//
//   two-finger tap    -> undo
//   three-finger tap  -> redo
//   one-finger double-tap -> undo (only when fingers do not draw, i.e. Pen only is on)
//
// A tap is: every finger goes down and comes up within TAP_MAX_MS, and no finger moves TAP_MAX_MOVE px or more.
// Anything that moved (a pan, a pinch) is not a tap, and neither is a touch that was cancelled or told to
// `taint()` (the caller knows a stroke was drawn or the view was moved).

export const TAP_MAX_MS = 250;
export const TAP_MAX_MOVE = 10;
export const DOUBLE_TAP_MAX_GAP_MS = 300;
export const DOUBLE_TAP_MAX_DIST = 24;

export type TapGesture = "undo" | "redo";

export interface TapOptions {
  /** Two fingers undo, three redo. */
  multiFinger: boolean;
  /** One-finger double-tap undoes. */
  doubleTap: boolean;
  /** Pen only: fingers do not draw. The double-tap needs this, so a tap never competes with finger writing. */
  penOnly: boolean;
}

interface Finger {
  x0: number;
  y0: number;
}

/** Decide a tap from touch pointers. One instance per writing surface. */
export class TapRecognizer {
  private fingers = new Map<number, Finger>();
  private tainted = false;
  private peak = 0;
  private startT = 0;
  private startX = 0;
  private startY = 0;
  private lastTap: { x: number; y: number; upT: number } | null = null;

  /** Touches currently down. */
  get count(): number {
    return this.fingers.size;
  }

  down(id: number, x: number, y: number, t: number): void {
    if (this.fingers.size === 0) {
      this.tainted = false;
      this.peak = 0;
      this.startT = t;
      this.startX = x;
      this.startY = y;
    }
    // A finger that arrives late is not part of a tap that is already underway.
    if (t - this.startT > TAP_MAX_MS) this.tainted = true;
    this.fingers.set(id, { x0: x, y0: y });
    this.peak = Math.max(this.peak, this.fingers.size);
  }

  move(id: number, x: number, y: number): void {
    const f = this.fingers.get(id);
    if (!f) return;
    if (Math.hypot(x - f.x0, y - f.y0) >= TAP_MAX_MOVE) this.taint();
  }

  /** Something other than a tap happened (a pinch, a pan, a stroke). */
  taint(): void {
    this.tainted = true;
    this.lastTap = null;
  }

  /** The touches were taken away (pointercancel): forget everything. */
  cancel(): void {
    this.fingers.clear();
    this.tainted = false;
    this.peak = 0;
    this.lastTap = null;
  }

  /** A finger lifted. Returns the gesture when this was the last finger of a tap. */
  up(id: number, x: number, y: number, t: number, opts: TapOptions): TapGesture | null {
    const f = this.fingers.get(id);
    if (!f) return null;
    if (Math.hypot(x - f.x0, y - f.y0) >= TAP_MAX_MOVE) this.tainted = true;
    this.fingers.delete(id);
    if (this.fingers.size > 0) return null;

    const peak = this.peak;
    const quick = t - this.startT <= TAP_MAX_MS;
    const isTap = !this.tainted && quick;
    this.peak = 0;
    this.tainted = false;

    if (!isTap) {
      this.lastTap = null;
      return null;
    }
    if (peak === 2 || peak === 3) {
      this.lastTap = null;
      if (!opts.multiFinger) return null;
      return peak === 2 ? "undo" : "redo";
    }
    if (peak !== 1) {
      this.lastTap = null;
      return null;
    }

    // One finger: a double-tap is two quick taps close together in time and place.
    const prev = this.lastTap;
    if (prev && this.startT - prev.upT <= DOUBLE_TAP_MAX_GAP_MS && Math.hypot(this.startX - prev.x, this.startY - prev.y) <= DOUBLE_TAP_MAX_DIST) {
      this.lastTap = null;
      return opts.doubleTap && opts.penOnly ? "undo" : null;
    }
    this.lastTap = { x: this.startX, y: this.startY, upT: t };
    return null;
  }
}
