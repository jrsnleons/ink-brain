import { PAPERS, type PaperId, type PatternId } from "../paper";

export const RULE_SPACING = 40;
export const TOP_MARGIN = 120;
export const MARGIN_LINE_X = 110;
export const DOT_SPACING = 32;
export const DOT_RADIUS = 1.6;
export const GRID_SPACING = 32;

/** Y positions of the horizontal rules on a lined page. */
export function ruleYs(height: number): number[] {
  const out: number[] = [];
  for (let y = TOP_MARGIN; y < height; y += RULE_SPACING) out.push(y);
  return out;
}

/** Dot centres on a dotted page. */
export function dotPoints(width: number, height: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let y = DOT_SPACING; y < height; y += DOT_SPACING) {
    for (let x = DOT_SPACING; x < width; x += DOT_SPACING) out.push([x, y]);
  }
  return out;
}

/** Positions of vertical and horizontal grid lines. */
export function gridLines(width: number, height: number): { xs: number[]; ys: number[] } {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let x = GRID_SPACING; x < width; x += GRID_SPACING) xs.push(x);
  for (let y = GRID_SPACING; y < height; y += GRID_SPACING) ys.push(y);
  return { xs, ys };
}

/** Paint paper colour and pattern in page units (ctx transform already scaled). */
export function drawBackground(
  ctx: CanvasRenderingContext2D,
  paperId: PaperId,
  pattern: PatternId,
  width: number,
  height: number,
): void {
  const paper = PAPERS[paperId];
  ctx.save();
  ctx.fillStyle = paper.page;
  ctx.fillRect(0, 0, width, height);

  if (pattern === "lined") {
    ctx.strokeStyle = paper.rule;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const y of ruleYs(height)) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
    ctx.globalAlpha = 0.1;
    ctx.strokeStyle = paper.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(MARGIN_LINE_X, 0);
    ctx.lineTo(MARGIN_LINE_X, height);
    ctx.stroke();
  } else if (pattern === "dotted") {
    ctx.fillStyle = paper.ink;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    for (const [x, y] of dotPoints(width, height)) {
      ctx.moveTo(x + DOT_RADIUS, y);
      ctx.arc(x, y, DOT_RADIUS, 0, Math.PI * 2);
    }
    ctx.fill();
  } else if (pattern === "grid") {
    const { xs, ys } = gridLines(width, height);
    ctx.strokeStyle = paper.rule;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const x of xs) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (const y of ys) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}
