"use client";

import { useEffect, useRef } from "react";
import type { Bounds } from "@/lib/ink/cache";
import { strokeBounds } from "@/lib/ink/cache";
import type { Stroke } from "@/lib/ink/types";

export const MAP_W = 150;
export const MAP_H = 120;
const PAD = 6;

/** World rectangle the map shows: everything written plus the current view, with a little room. */
export function mapWorld(bounds: Bounds | null, corners: ReadonlyArray<readonly [number, number]>): Bounds {
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  let x0 = Math.min(...xs);
  let x1 = Math.max(...xs);
  let y0 = Math.min(...ys);
  let y1 = Math.max(...ys);
  if (bounds) {
    x0 = Math.min(x0, bounds.x);
    y0 = Math.min(y0, bounds.y);
    x1 = Math.max(x1, bounds.x + bounds.w);
    y1 = Math.max(y1, bounds.y + bounds.h);
  }
  const w = Math.max(1, x1 - x0);
  const h = Math.max(1, y1 - y0);
  return { x: x0 - w * 0.04, y: y0 - h * 0.04, w: w * 1.08, h: h * 1.08 };
}

/** Uniform fit of a world rectangle into the map (letterboxed). Returns map px per world unit and the offset. */
export function mapFit(world: Bounds, w = MAP_W, h = MAP_H): { k: number; ox: number; oy: number } {
  const k = Math.min((w - 2 * PAD) / world.w, (h - 2 * PAD) / world.h);
  return { k, ox: (w - world.w * k) / 2 - world.x * k, oy: (h - world.h * k) / 2 - world.y * k };
}

export function Minimap(props: {
  strokes: Stroke[];
  bounds: Bounds | null;
  corners: Array<[number, number]>;
  /** Centre of the current view, page units (used by the arrow keys). */
  center: [number, number];
  onNavigate(x: number, y: number): void;
  /** CSS class for position, so the parent can place it. */
  className?: string;
  accent: string;
}) {
  const { strokes, bounds, corners, onNavigate } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef(false);
  const world = mapWorld(bounds, corners);
  const { k, ox, oy } = mapFit(world);

  // Draw the strokes. Redone only when the strokes or the shown world rectangle change.
  const key = `${world.x.toFixed(0)},${world.y.toFixed(0)},${world.w.toFixed(0)},${world.h.toFixed(0)}`;
  useEffect(() => {
    const c = canvasRef.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const d = Math.min(2, window.devicePixelRatio || 1);
    c.width = MAP_W * d;
    c.height = MAP_H * d;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, MAP_W, MAP_H);
    ctx.strokeStyle = "#8A8A8A";
    ctx.fillStyle = "#8A8A8A";
    ctx.lineWidth = 1.8;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (strokes.length > 1500) {
      // Many strokes: one tiny box each.
      ctx.beginPath();
      for (const s of strokes) {
        if (s.points.length === 0) continue;
        const b = strokeBounds(s);
        ctx.rect(b.x * k + ox, b.y * k + oy, Math.max(1, b.w * k), Math.max(1, b.h * k));
      }
      ctx.fill();
      return;
    }
    ctx.beginPath();
    for (const s of strokes) {
      const pts = s.points;
      if (pts.length === 0) continue;
      const step = Math.max(1, Math.floor(pts.length / 12));
      ctx.moveTo(pts[0].x * k + ox, pts[0].y * k + oy);
      for (let i = step; i < pts.length; i += step) ctx.lineTo(pts[i].x * k + ox, pts[i].y * k + oy);
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x * k + ox + 0.01, last.y * k + oy);
    }
    ctx.stroke();
    // `key` stands in for k/ox/oy.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes, key]);

  const at = (e: React.PointerEvent): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    const mx = ((e.clientX - r.left) / r.width) * MAP_W;
    const my = ((e.clientY - r.top) / r.height) * MAP_H;
    return [(mx - ox) / k, (my - oy) / k];
  };

  const poly = corners.map(([x, y]) => `${(x * k + ox).toFixed(1)},${(y * k + oy).toFixed(1)}`).join(" ");

  return (
    <div
      role="group"
      aria-label="Map of the whole canvas. Tap or drag to move the view, arrow keys to nudge."
      data-testid="minimap"
      tabIndex={0}
      className={`pointer-events-auto touch-none overflow-hidden rounded-[10px] border border-[#262626] bg-[#0A0A0A]/90 outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA] ${props.className ?? ""}`}
      style={{ width: MAP_W, height: MAP_H, touchAction: "none" }}
      onPointerDown={(e) => {
        dragRef.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* synthetic pointer */
        }
        const [x, y] = at(e);
        onNavigate(x, y);
      }}
      onPointerMove={(e) => {
        if (!dragRef.current) return;
        const [x, y] = at(e);
        onNavigate(x, y);
      }}
      onPointerUp={() => {
        dragRef.current = false;
      }}
      onPointerCancel={() => {
        dragRef.current = false;
      }}
      onKeyDown={(e) => {
        const xs = corners.map((c) => c[0]);
        const ys = corners.map((c) => c[1]);
        const w = Math.max(...xs) - Math.min(...xs);
        const h = Math.max(...ys) - Math.min(...ys);
        const [cx, cy] = props.center;
        const step = e.shiftKey ? 0.9 : 0.35;
        const move: Record<string, [number, number]> = {
          ArrowLeft: [-w * step, 0],
          ArrowRight: [w * step, 0],
          ArrowUp: [0, -h * step],
          ArrowDown: [0, h * step],
        };
        const m = move[e.key];
        if (!m) return;
        e.preventDefault();
        onNavigate(cx + m[0], cy + m[1]);
      }}
    >
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0" style={{ width: MAP_W, height: MAP_H }} aria-hidden="true" />
      <svg width={MAP_W} height={MAP_H} className="pointer-events-none absolute inset-0" aria-hidden="true">
        <polygon points={poly} fill={`${props.accent}22`} stroke="#FFFFFF" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
