// Paper pattern for the infinite freeform canvas: drawn only for what is in view, at any zoom and angle.
import { PAPERS, type PaperId, type PatternId } from "@/lib/paper";
import { DOT_RADIUS, DOT_SPACING, GRID_SPACING, RULE_SPACING } from "@/lib/ink/pattern";
import type { Viewport } from "@/lib/ink/types";
import { pageMatrix, viewBounds, type Size } from "./transform";

/** Spacing in page units, doubled while the pattern would be denser than `minPx` on screen. Also returns a fade. */
export function patternStep(base: number, scale: number, minPx = 14): { step: number; fade: number } {
  let step = base;
  while (step * scale < minPx && step < base * 1024) step *= 2;
  const px = step * scale;
  // Fade the pattern out smoothly when it is small on screen.
  const fade = Math.max(0.25, Math.min(1, (px - 6) / 14));
  return { step, fade };
}

/**
 * Paint the paper colour over the whole canvas and then the pattern in world coordinates.
 * `v` is an absolute viewport (scale = css px per page unit); `dpr` the backing-store ratio.
 */
export function drawInfiniteBackground(
  ctx: CanvasRenderingContext2D,
  paperId: PaperId,
  pattern: PatternId,
  v: Viewport,
  size: Size,
  dpr: number,
): void {
  const paper = PAPERS[paperId];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = paper.page;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (pattern === "blank") return;

  const [a, b, c, d, e, f] = pageMatrix(v, size);
  ctx.setTransform(a * dpr, b * dpr, c * dpr, d * dpr, e * dpr, f * dpr);
  const box = viewBounds(v, size, 8);
  ctx.save();

  if (pattern === "dotted") {
    const { step, fade } = patternStep(DOT_SPACING, v.scale);
    const r = Math.max(DOT_RADIUS, 0.8 / v.scale);
    ctx.fillStyle = paper.ink;
    ctx.globalAlpha = 0.28 * fade + (fade < 1 ? 0.06 : 0);
    ctx.beginPath();
    const i0 = Math.floor(box.x / step);
    const i1 = Math.ceil((box.x + box.w) / step);
    const j0 = Math.floor(box.y / step);
    const j1 = Math.ceil((box.y + box.h) / step);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) <= 60000) {
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const x = i * step;
          const y = j * step;
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, Math.PI * 2);
        }
      }
      ctx.fill();
    }
  } else {
    const base = pattern === "lined" ? RULE_SPACING : GRID_SPACING;
    const { step, fade } = patternStep(base, v.scale, 10);
    ctx.strokeStyle = paper.rule;
    ctx.globalAlpha = fade;
    ctx.lineWidth = Math.max(1.5, 1 / v.scale);
    ctx.beginPath();
    const j0 = Math.floor(box.y / step);
    const j1 = Math.ceil((box.y + box.h) / step);
    if (j1 - j0 < 4000) {
      for (let j = j0; j <= j1; j++) {
        ctx.moveTo(box.x, j * step);
        ctx.lineTo(box.x + box.w, j * step);
      }
    }
    if (pattern === "grid") {
      const i0 = Math.floor(box.x / step);
      const i1 = Math.ceil((box.x + box.w) / step);
      if (i1 - i0 < 4000) {
        for (let i = i0; i <= i1; i++) {
          ctx.moveTo(i * step, box.y);
          ctx.lineTo(i * step, box.y + box.h);
        }
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}
