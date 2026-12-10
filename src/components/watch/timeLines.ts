import type { Stroke } from "@/lib/ink/types";

export type TimedLine = {
  /** Vertical centre of the line in page units (where the margin label sits). */
  y: number;
  /** Left edge of the line's ink in page units (where a freeform canvas puts the label, just before it). */
  x: number;
  /** Earliest video time (seconds) of any stroke in the line. */
  time: number;
  strokes: number;
};

/** The paper's rule spacing; a line of handwriting is about this tall. */
export const LINE_HEIGHT = 40;

/**
 * Group a page's timed pen strokes into written lines and give each the earliest video time.
 *
 * Each stroke claims a band one line high around its bounding-box centre; bands that overlap are one
 * line. Highlighter strokes and strokes without a video time are ignored. Result is sorted top to bottom.
 */
export function groupTimedLines(strokes: readonly Stroke[], lineHeight: number = LINE_HEIGHT): TimedLine[] {
  const items: { cy: number; x: number; start: number; end: number; time: number }[] = [];
  for (const s of strokes) {
    if (s.tool === "highlighter" || typeof s.video_time_s !== "number" || !Number.isFinite(s.video_time_s)) continue;
    if (s.points.length === 0) continue;
    let min = Infinity;
    let max = -Infinity;
    let left = Infinity;
    for (const p of s.points) {
      if (p.y < min) min = p.y;
      if (p.y > max) max = p.y;
      if (p.x < left) left = p.x;
    }
    const cy = (min + max) / 2;
    items.push({ cy, x: left, start: cy - lineHeight / 2, end: cy + lineHeight / 2, time: s.video_time_s });
  }
  items.sort((a, b) => a.cy - b.cy);

  const lines: TimedLine[] = [];
  let curEnd = -Infinity;
  let sum = 0;
  let cur: TimedLine | null = null;
  for (const it of items) {
    if (cur && it.start < curEnd) {
      cur.strokes += 1;
      sum += it.cy;
      cur.y = sum / cur.strokes;
      cur.time = Math.min(cur.time, it.time);
      cur.x = Math.min(cur.x, it.x);
      curEnd = Math.max(curEnd, it.end);
    } else {
      cur = { y: it.cy, x: it.x, time: it.time, strokes: 1 };
      sum = it.cy;
      lines.push(cur);
      curEnd = it.end;
    }
  }
  return lines;
}
