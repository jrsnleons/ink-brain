"use client";

import { useEffect, useRef } from "react";
import { PAPERS, effectivePattern, type PaperId, type PatternId } from "@/lib/paper";
import { drawStrokeCached, strokesBounds } from "@/lib/ink/cache";
import type { Stroke } from "@/lib/ink/types";

export const THUMB_W = 240;
export const THUMB_H = 150;

/** Small picture of a freeform canvas: the paper, a few dots and every stroke scaled to fit. */
export function CanvasThumb({
  strokes,
  paper,
  pattern,
  label,
}: {
  strokes: Stroke[];
  paper: PaperId;
  pattern: PatternId;
  label: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const d = Math.min(2, window.devicePixelRatio || 1);
    c.width = THUMB_W * d;
    c.height = THUMB_H * d;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    const p = PAPERS[paper];
    ctx.fillStyle = p.page;
    ctx.fillRect(0, 0, THUMB_W, THUMB_H);
    const kind = effectivePattern(pattern);
    if (kind === "grid") {
      ctx.strokeStyle = p.rule;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 10; x < THUMB_W; x += 14) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, THUMB_H);
      }
      for (let y = 10; y < THUMB_H; y += 14) {
        ctx.moveTo(0, y);
        ctx.lineTo(THUMB_W, y);
      }
      ctx.stroke();
    } else if (kind === "dotted") {
      ctx.fillStyle = p.ink;
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      for (let y = 10; y < THUMB_H; y += 14) {
        for (let x = 10; x < THUMB_W; x += 14) ctx.rect(x, y, 1.4, 1.4);
      }
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    const b = strokesBounds(strokes);
    if (!b) return;
    const m = 14;
    const k = Math.min((THUMB_W - 2 * m) / b.w, (THUMB_H - 2 * m) / b.h, 1);
    const ox = (THUMB_W - b.w * k) / 2 - b.x * k;
    const oy = (THUMB_H - b.h * k) / 2 - b.y * k;
    ctx.setTransform(d * k, 0, 0, d * k, d * ox, d * oy);
    for (const s of strokes) {
      // Very small strokes disappear at this size; a hairline minimum keeps the picture readable.
      drawStrokeCached(ctx, { ...s, size: Math.max(s.size, 1.2 / k) }, paper);
    }
  }, [strokes, paper, pattern]);
  return <canvas ref={ref} role="img" aria-label={label} style={{ width: "100%", aspectRatio: `${THUMB_W} / ${THUMB_H}` }} className="block rounded-t-[13px]" />;
}
