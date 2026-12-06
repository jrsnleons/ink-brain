import { describe, expect, it } from "vitest";
import type { Stroke } from "@/lib/ink/types";
import { groupTimedLines } from "./timeLines";

function stroke(y0: number, y1: number, time: number | undefined, tool: Stroke["tool"] = "pen"): Stroke {
  return {
    id: `${y0}-${time}`,
    tool,
    color: "ink",
    size: 4,
    points: [
      { x: 100, y: y0, pressure: 0.5, t: 0 },
      { x: 200, y: y1, pressure: 0.5, t: 10 },
    ],
    ...(time === undefined ? {} : { video_time_s: time }),
  };
}

describe("groupTimedLines", () => {
  it("returns nothing for untimed or empty pages", () => {
    expect(groupTimedLines([])).toEqual([]);
    expect(groupTimedLines([stroke(200, 210, undefined)])).toEqual([]);
  });

  it("merges strokes on one line and keeps the earliest time", () => {
    const lines = groupTimedLines([stroke(200, 215, 70), stroke(198, 220, 65), stroke(205, 210, 90)]);
    expect(lines).toHaveLength(1);
    expect(lines[0].time).toBe(65);
    expect(lines[0].strokes).toBe(3);
    expect(lines[0].y).toBeGreaterThan(195);
    expect(lines[0].y).toBeLessThan(225);
  });

  it("splits lines one rule apart and sorts top to bottom", () => {
    const lines = groupTimedLines([stroke(400, 420, 130), stroke(200, 220, 65)]);
    expect(lines.map((l) => l.time)).toEqual([65, 130]);
    expect(lines[0].y).toBeLessThan(lines[1].y);
  });

  it("keeps adjacent rules (40 apart) separate", () => {
    const lines = groupTimedLines([stroke(200, 200, 10), stroke(240, 240, 20), stroke(280, 280, 30)]);
    expect(lines.map((l) => l.time)).toEqual([10, 20, 30]);
  });

  it("ignores highlighter strokes", () => {
    expect(groupTimedLines([stroke(200, 210, 5, "highlighter")])).toEqual([]);
  });

  it("uses the stroke's vertical extent, so a tall stroke sits at its centre", () => {
    const [line] = groupTimedLines([stroke(180, 260, 12)]);
    expect(line.y).toBe(220);
  });
});
