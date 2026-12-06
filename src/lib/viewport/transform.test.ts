import { describe, expect, it } from "vitest";
import {
  deltaMatrix,
  fitRect,
  fitWidth,
  pageMatrix,
  pageToScreen,
  panByScreen,
  parseViewport,
  rotateAt,
  screenToPage,
  snapRotation,
  solveGesture,
  viewBounds,
  zoomAt,
} from "./transform";
import type { Viewport } from "@/lib/ink/types";

const size = { w: 1280, h: 800 };
const opts = { minScale: 0.1, maxScale: 6, allowRotate: true };

describe("screen <-> page", () => {
  const cases: Viewport[] = [
    { x: 500, y: 700, scale: 1, rotation: 0 },
    { x: -300, y: 40, scale: 0.37, rotation: 30 },
    { x: 1234, y: -999, scale: 3.3, rotation: -75 },
    { x: 0, y: 0, scale: 1.5, rotation: 180 },
    { x: 10, y: 20, scale: 4, rotation: 271 },
  ];
  it("round-trips at various scales and rotations", () => {
    for (const v of cases) {
      for (const [sx, sy] of [[0, 0], [640, 400], [1279, 3], [200, 777]]) {
        const [px, py] = screenToPage(v, size, sx, sy);
        const [rx, ry] = pageToScreen(v, size, px, py);
        expect(rx).toBeCloseTo(sx, 6);
        expect(ry).toBeCloseTo(sy, 6);
      }
    }
  });
  it("puts the viewport point at the centre", () => {
    for (const v of cases) {
      const [sx, sy] = pageToScreen(v, size, v.x, v.y);
      expect(sx).toBeCloseTo(640);
      expect(sy).toBeCloseTo(400);
    }
  });
  it("rotates clockwise on screen", () => {
    const v: Viewport = { x: 0, y: 0, scale: 1, rotation: 90 };
    const [sx, sy] = pageToScreen(v, size, 100, 0);
    expect(sx).toBeCloseTo(640);
    expect(sy).toBeCloseTo(500);
  });
  it("matrix agrees with pageToScreen", () => {
    for (const v of cases) {
      const [a, b, c, d, e, f] = pageMatrix(v, size);
      const [sx, sy] = pageToScreen(v, size, 321, -45);
      expect(a * 321 + c * -45 + e).toBeCloseTo(sx, 6);
      expect(b * 321 + d * -45 + f).toBeCloseTo(sy, 6);
    }
  });
  it("viewBounds covers the corners", () => {
    const b = viewBounds({ x: 0, y: 0, scale: 1, rotation: 0 }, size);
    expect(b).toMatchObject({ x: -640, y: -400, w: 1280, h: 800 });
  });
});

describe("solveGesture", () => {
  const v0: Viewport = { x: 500, y: 600, scale: 1, rotation: 0 };
  it("keeps the page points under both fingers", () => {
    const start = { a: [400, 300] as const, b: [700, 500] as const };
    const cur = { a: [450, 280] as const, b: [820, 420] as const };
    const v1 = solveGesture(v0, size, start, cur, { ...opts, snap: false });
    const pa = screenToPage(v0, size, ...start.a);
    const pb = screenToPage(v0, size, ...start.b);
    const sa = pageToScreen(v1, size, pa[0], pa[1]);
    const sb = pageToScreen(v1, size, pb[0], pb[1]);
    // A similarity transform keeps the start midpoint under the current midpoint.
    expect((sa[0] + sb[0]) / 2).toBeCloseTo((cur.a[0] + cur.b[0]) / 2, 4);
    expect((sa[1] + sb[1]) / 2).toBeCloseTo((cur.a[1] + cur.b[1]) / 2, 4);
    // And the finger distance matches (scale) and the direction matches (rotation).
    expect(Math.hypot(sb[0] - sa[0], sb[1] - sa[1])).toBeCloseTo(Math.hypot(cur.b[0] - cur.a[0], cur.b[1] - cur.a[1]), 4);
    expect(Math.atan2(sb[1] - sa[1], sb[0] - sa[0])).toBeCloseTo(Math.atan2(cur.b[1] - cur.a[1], cur.b[0] - cur.a[0]), 4);
  });
  it("pure translation pans without zoom or rotation", () => {
    const start = { a: [400, 300] as const, b: [600, 300] as const };
    const cur = { a: [450, 350] as const, b: [650, 350] as const };
    const v1 = solveGesture(v0, size, start, cur, opts);
    expect(v1.scale).toBeCloseTo(1);
    expect(v1.rotation).toBeCloseTo(0);
    expect(v1.x).toBeCloseTo(450);
    expect(v1.y).toBeCloseTo(550);
  });
  it("spreading the fingers zooms in", () => {
    const start = { a: [500, 400] as const, b: [700, 400] as const };
    const cur = { a: [400, 400] as const, b: [800, 400] as const };
    const v1 = solveGesture(v0, size, start, cur, opts);
    expect(v1.scale).toBeCloseTo(2);
  });
  it("twisting by +30 degrees rotates by 30 (snap off)", () => {
    const start = { a: [540, 400] as const, b: [740, 400] as const };
    const r = (30 * Math.PI) / 180;
    const cur = { a: start.a, b: [540 + 200 * Math.cos(r), 400 + 200 * Math.sin(r)] as const };
    const v1 = solveGesture(v0, size, start, cur, { ...opts, snap: false });
    expect(v1.rotation).toBeCloseTo(30, 4);
    expect(v1.scale).toBeCloseTo(1, 6);
  });
  it("clamps the scale", () => {
    const start = { a: [600, 400] as const, b: [610, 400] as const };
    const cur = { a: [0, 400] as const, b: [1200, 400] as const };
    expect(solveGesture(v0, size, start, cur, { ...opts, maxScale: 4 }).scale).toBe(4);
    expect(solveGesture(v0, size, cur, start, { ...opts, minScale: 0.5 }).scale).toBe(0.5);
  });
  it("ignores twist when rotation is not allowed", () => {
    const start = { a: [540, 400] as const, b: [740, 400] as const };
    const cur = { a: [540, 400] as const, b: [740, 600] as const };
    expect(solveGesture(v0, size, start, cur, { ...opts, allowRotate: false }).rotation).toBe(0);
  });
  it("snaps near the right angles", () => {
    const start = { a: [540, 400] as const, b: [740, 400] as const };
    const r = (2 * Math.PI) / 180;
    const cur = { a: start.a, b: [540 + 200 * Math.cos(r), 400 + 200 * Math.sin(r)] as const };
    expect(solveGesture(v0, size, start, cur, opts).rotation).toBe(0);
  });
});

describe("snapRotation", () => {
  it("snaps within 4 degrees", () => {
    expect(snapRotation(3.9)).toBe(0);
    expect(snapRotation(-3)).toBe(0);
    expect(snapRotation(87)).toBe(90);
    expect(snapRotation(94)).toBe(90);
    expect(snapRotation(176)).toBe(180);
    expect(snapRotation(-176)).toBe(180);
    expect(snapRotation(268)).toBe(-90);
    expect(snapRotation(363)).toBe(0);
  });
  it("leaves other angles alone", () => {
    expect(snapRotation(5)).toBe(5);
    expect(snapRotation(30)).toBe(30);
    expect(snapRotation(45)).toBe(45);
    expect(snapRotation(-50)).toBe(-50);
  });
});

describe("pan, zoom, rotate helpers", () => {
  const v: Viewport = { x: 100, y: 100, scale: 2, rotation: 90 };
  it("panByScreen moves the content with the finger", () => {
    const p = screenToPage(v, size, 300, 300);
    const v2 = panByScreen(v, 40, -25);
    const [sx, sy] = pageToScreen(v2, size, p[0], p[1]);
    expect(sx).toBeCloseTo(340);
    expect(sy).toBeCloseTo(275);
  });
  it("zoomAt keeps the cursor point fixed and respects limits", () => {
    const p = screenToPage(v, size, 200, 500);
    const v2 = zoomAt(v, size, 1.5, 200, 500, 0.5, 4);
    expect(v2.scale).toBeCloseTo(3);
    const [sx, sy] = pageToScreen(v2, size, p[0], p[1]);
    expect(sx).toBeCloseTo(200);
    expect(sy).toBeCloseTo(500);
    expect(zoomAt(v, size, 10, 0, 0, 0.5, 4).scale).toBe(4);
  });
  it("rotateAt rotates around the centre by default", () => {
    const v2 = rotateAt({ x: 5, y: 6, scale: 1, rotation: 0 }, size, 15);
    expect(v2.rotation).toBe(15);
    expect(v2.x).toBeCloseTo(5);
    expect(v2.y).toBeCloseTo(6);
  });
});

describe("fit", () => {
  it("fitWidth shows the top of the page at scale to width", () => {
    const s = { w: 1012, h: 800 };
    const v = fitWidth(s, 1000, { margin: 6 });
    expect(v.scale).toBeCloseTo(1);
    expect(v.rotation).toBe(0);
    const [sx, sy] = pageToScreen(v, s, 0, 0);
    expect(sx).toBeCloseTo(6);
    expect(sy).toBeCloseTo(6);
  });
  it("fitWidth honours maxWidth", () => {
    expect(fitWidth({ w: 1600, h: 800 }, 1000, { margin: 0, maxWidth: 800 }).scale).toBeCloseTo(0.8);
  });
  it("fitRect centres and clamps", () => {
    const v = fitRect(size, { x: -1000, y: 0, w: 4000, h: 1000 }, 0.1, 6, 40);
    expect(v.x).toBe(1000);
    expect(v.y).toBe(500);
    expect(v.scale).toBeCloseTo(1200 / 4000);
    expect(fitRect(size, { x: 0, y: 0, w: 1, h: 1 }, 0.1, 6).scale).toBe(6);
  });
});

describe("deltaMatrix", () => {
  it("carries rendered content to the new view", () => {
    const a: Viewport = { x: 10, y: 20, scale: 1, rotation: 0 };
    const b: Viewport = { x: 80, y: -30, scale: 2.2, rotation: 33 };
    const [m0, m1, m2, m3, m4, m5] = deltaMatrix(a, b, size);
    const [px, py] = [55, 66];
    const [sx0, sy0] = pageToScreen(a, size, px, py);
    const [sx1, sy1] = pageToScreen(b, size, px, py);
    expect(m0 * sx0 + m2 * sy0 + m4).toBeCloseTo(sx1, 6);
    expect(m1 * sx0 + m3 * sy0 + m5).toBeCloseTo(sy1, 6);
  });
});

describe("parseViewport", () => {
  it("accepts good objects only", () => {
    expect(parseViewport({ x: 1, y: 2, scale: 1, rotation: 0 })).toEqual({ x: 1, y: 2, scale: 1, rotation: 0 });
    expect(parseViewport({ x: 1, y: 2, scale: 0, rotation: 0 })).toBeNull();
    expect(parseViewport({ x: "1" })).toBeNull();
    expect(parseViewport(null)).toBeNull();
  });
});
