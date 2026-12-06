import { PAPERS, effectivePattern, type PaperId, type PatternId } from "../paper";

export const DOT_SPACING = 32;
export const DOT_RADIUS = 1.6;
export const GRID_SPACING = 32;

/** Dot centres on a dotted page. `y0`..`y1` limits the rows (used to paint only the visible part of a tall page). */
export function dotPoints(width: number, height: number, y0 = 0, y1 = height): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const first = Math.max(DOT_SPACING, Math.ceil(y0 / DOT_SPACING) * DOT_SPACING);
  for (let y = first; y < height && y <= y1; y += DOT_SPACING) {
    for (let x = DOT_SPACING; x < width; x += DOT_SPACING) out.push([x, y]);
  }
  return out;
}

/** Positions of vertical and horizontal grid lines. `y0`..`y1` limits the horizontal lines. */
export function gridLines(width: number, height: number, y0 = 0, y1 = height): { xs: number[]; ys: number[] } {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let x = GRID_SPACING; x < width; x += GRID_SPACING) xs.push(x);
  const first = Math.max(GRID_SPACING, Math.ceil(y0 / GRID_SPACING) * GRID_SPACING);
  for (let y = first; y < height && y <= y1; y += GRID_SPACING) ys.push(y);
  return { xs, ys };
}

/** Paint paper colour and pattern in page units (ctx transform already scaled). */
export function drawBackground(
  ctx: CanvasRenderingContext2D,
  paperId: PaperId,
  pattern: PatternId,
  width: number,
  height: number,
  /** Only paint pattern rows between these page y values (a tall page is mostly off screen). */
  visible?: { y0: number; y1: number },
): void {
  const paper = PAPERS[paperId];
  ctx.save();
  ctx.fillStyle = paper.page;
  ctx.fillRect(0, 0, width, height);
  const y0 = visible ? visible.y0 - 4 : 0;
  const y1 = visible ? visible.y1 + 4 : height;

  const kind = effectivePattern(pattern);
  if (kind === "dotted") {
    ctx.fillStyle = paper.ink;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    for (const [x, y] of dotPoints(width, height, y0, y1)) {
      ctx.moveTo(x + DOT_RADIUS, y);
      ctx.arc(x, y, DOT_RADIUS, 0, Math.PI * 2);
    }
    ctx.fill();
  } else if (kind === "grid") {
    const { xs, ys } = gridLines(width, height, y0, y1);
    ctx.strokeStyle = paper.rule;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const top = Math.max(0, y0);
    const bottom = Math.min(height, y1);
    for (const x of xs) {
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
    }
    for (const y of ys) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}
