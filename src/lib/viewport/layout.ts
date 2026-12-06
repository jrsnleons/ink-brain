// Vertical layout of a column of pages. Pages normally are PAGE_HEIGHT tall; a long journal entry is one page
// that is taller and grows as the person writes.
import { PAGE_HEIGHT } from "@/lib/ink/types";

/** World-space gap between stacked pages. */
export const PAGE_GAP = 48;

export function pageHeightAt(heights: ReadonlyArray<number> | undefined, i: number): number {
  const h = heights?.[i];
  return h !== undefined && h > 0 ? h : PAGE_HEIGHT;
}

/** Top y of each of `count` pages in world units. */
export function pageTops(heights: ReadonlyArray<number> | undefined, count: number): number[] {
  const out: number[] = [];
  let y = 0;
  for (let i = 0; i < count; i++) {
    out.push(y);
    y += pageHeightAt(heights, i) + PAGE_GAP;
  }
  return out;
}

/** Total height of the column. */
export function columnHeight(heights: ReadonlyArray<number> | undefined, count: number): number {
  const n = Math.max(1, count);
  return pageTops(heights, n)[n - 1] + pageHeightAt(heights, n - 1);
}

/** The page whose slot (including the gap above it) contains world y, or -1 above the first page. */
export function pageIndexAtY(tops: ReadonlyArray<number>, y: number): number {
  let found = -1;
  for (let i = 0; i < tops.length; i++) {
    if (tops[i] - PAGE_GAP / 2 <= y) found = i;
    else break;
  }
  return found;
}

export function sameHeights(a: ReadonlyArray<number> | undefined, b: ReadonlyArray<number> | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
