"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TYPE_COLOR } from "@/components/search/format";
import { boundsOf, nodeRadius, type Graph } from "@/lib/links/graph";

type View = { x: number; y: number; k: number };
const MIN_K = 0.15;
const MAX_K = 8;
const TAP_SLOP = 8;
const HIT_PX = 16;

function fit(graph: Graph, w: number, h: number): View {
  const b = boundsOf(graph.nodes);
  const bw = Math.max(1, b.maxX - b.minX);
  const bh = Math.max(1, b.maxY - b.minY);
  const k = Math.max(MIN_K, Math.min(2, (w - 64) / bw, (h - 64) / bh));
  return { k, x: w / 2 - ((b.minX + b.maxX) / 2) * k, y: h / 2 - ((b.minY + b.maxY) / 2) * k };
}

/**
 * Pan (one finger or drag), pinch or wheel to zoom, tap a node to open it. SVG, so it stays crisp;
 * all edges are one path and labels are limited, which keeps ~1,000 nodes smooth.
 */
export function GraphView(props: {
  graph: Graph;
  centreId?: string;
  onOpen(id: string): void;
  /** Node ids drawn dimmed (filtered out) */
  dim?: Set<string>;
  className?: string;
}) {
  const { graph, centreId } = props;
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [hover, setHover] = useState<string | null>(null);
  const viewRef = useRef(view);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: number; startX: number; startY: number; pinch: number } | null>(null);
  const fitted = useRef<Graph | null>(null);

  useEffect(() => {
    viewRef.current = view;
  });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // Fit the graph when it (or the box) first has a size, and whenever the graph changes.
  useEffect(() => {
    if (size.w === 0 || size.h === 0 || fitted.current === graph) return;
    fitted.current = graph;
    const v = fit(graph, size.w, size.h);
    viewRef.current = v;
    setView(v);
  }, [graph, size]);

  const index = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph]);
  const byDegree = useMemo(() => [...graph.nodes].sort((a, b) => b.degree - a.degree || (a.id < b.id ? -1 : 1)), [graph]);
  const edgePath = useMemo(() => {
    const centre = centreId;
    const d: string[] = [];
    const hi: string[] = [];
    for (const e of graph.edges) {
      const a = index.get(e.source);
      const b = index.get(e.target);
      if (!a || !b) continue;
      const seg = `M${a.x} ${a.y}L${b.x} ${b.y}`;
      (centre && (e.source === centre || e.target === centre) ? hi : d).push(seg);
    }
    return { plain: d.join(""), hi: hi.join("") };
  }, [graph, index, centreId]);

  const nearest = useCallback(
    (px: number, py: number): string | null => {
      const v = viewRef.current;
      const gx = (px - v.x) / v.k;
      const gy = (py - v.y) / v.k;
      let best: string | null = null;
      let bestD = Infinity;
      for (const n of graph.nodes) {
        const d = Math.hypot(n.x - gx, n.y - gy) * v.k;
        const reach = Math.max(HIT_PX, nodeRadius(n.degree) * Math.sqrt(v.k));
        if (d < reach && d < bestD) {
          bestD = d;
          best = n.id;
        }
      }
      return best;
    },
    [graph],
  );

  const local = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const zoomAt = (px: number, py: number, factor: number) => {
    const v = viewRef.current;
    const k = Math.max(MIN_K, Math.min(MAX_K, v.k * factor));
    const next = { k, x: px - (px - v.x) * (k / v.k), y: py - (py - v.y) * (k / v.k) };
    viewRef.current = next;
    setView(next);
  };

  const onWheel = (e: React.WheelEvent) => {
    const p = local(e);
    zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015));
  };

  const dist = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    gesture.current ??= { moved: 0, startX: p.x, startY: p.y, pinch: 0 };
    if (pointers.current.size === 2) gesture.current.pinch = dist();
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const p = local(e);
    const prev = pointers.current.get(e.pointerId);
    if (!prev) {
      if (e.pointerType === "mouse") setHover(nearest(p.x, p.y));
      return;
    }
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    if (!g) return;
    g.moved = Math.max(g.moved, Math.hypot(p.x - g.startX, p.y - g.startY));
    if (pointers.current.size >= 2) {
      const d = dist();
      if (g.pinch > 0 && d > 0) {
        const [a, b] = [...pointers.current.values()];
        zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / g.pinch);
      }
      g.pinch = d;
      g.moved = Math.max(g.moved, TAP_SLOP + 1);
    } else if (g.moved > 2) {
      const v = viewRef.current;
      const next = { ...v, x: v.x + (p.x - prev.x), y: v.y + (p.y - prev.y) };
      viewRef.current = next;
      setView(next);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const p = local(e);
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (pointers.current.size === 0) {
      gesture.current = null;
      if (g && g.moved <= TAP_SLOP && e.type === "pointerup") {
        const id = nearest(p.x, p.y);
        if (id) props.onOpen(id);
      }
    } else if (pointers.current.size === 1 && g) {
      g.pinch = 0;
    }
  };

  const labelCount = Math.min(graph.nodes.length, Math.floor(10 + Math.max(0, view.k - 0.4) * 60));
  const labelled = new Set(byDegree.slice(0, labelCount).map((n) => n.id));
  if (centreId) labelled.add(centreId);
  if (hover) labelled.add(hover);
  const rScale = 1 / Math.sqrt(view.k);

  return (
    <div
      ref={box}
      className={`relative touch-none select-none overflow-hidden ${props.className ?? ""}`}
      data-testid="graph-box"
      onWheel={onWheel}
    >
      <svg
        width={size.w}
        height={size.h}
        role="img"
        aria-label={`Graph of ${graph.nodes.length} notes and ${graph.edges.length} links. Drag to move, pinch to zoom, tap a note to open it.`}
        data-testid="graph-svg"
        data-nodes={graph.nodes.length}
        data-edges={graph.edges.length}
        className="block"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setHover(null)}
        style={{ cursor: hover ? "pointer" : "grab" }}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          <path d={edgePath.plain} fill="none" stroke="#3B3B46" strokeWidth={1 / view.k} strokeLinecap="round" />
          <path d={edgePath.hi} fill="none" stroke="#A78BFA" strokeWidth={1.6 / view.k} strokeLinecap="round" />
          {graph.nodes.map((n) => {
            const dim = props.dim?.has(n.id);
            const centre = n.id === centreId;
            return (
              <circle
                key={n.id}
                data-testid="graph-node"
                data-id={n.id}
                data-title={n.title}
                cx={n.x}
                cy={n.y}
                r={nodeRadius(n.degree) * rScale * (centre ? 1.35 : 1)}
                fill={TYPE_COLOR[n.type]}
                fillOpacity={dim ? 0.18 : 1}
                stroke={centre || hover === n.id ? "#FFFFFF" : "none"}
                strokeWidth={2 / view.k}
              />
            );
          })}
          {graph.nodes.map((n) =>
            labelled.has(n.id) ? (
              <text
                key={n.id}
                x={n.x}
                y={n.y + (nodeRadius(n.degree) * rScale + 12 / view.k)}
                textAnchor="middle"
                fontSize={11 / view.k}
                fill={props.dim?.has(n.id) ? "#6B6B6B" : "#D6D6D6"}
                stroke="#000"
                strokeWidth={3 / view.k}
                paintOrder="stroke"
                pointerEvents="none"
              >
                {n.title.length > 28 ? `${n.title.slice(0, 27)}…` : n.title}
              </text>
            ) : null,
          )}
        </g>
      </svg>
      <div className="absolute bottom-2 right-2 flex flex-col gap-1.5">
        {(
          [
            ["Zoom in", "+", 1.5],
            ["Zoom out", "−", 1 / 1.5],
          ] as const
        ).map(([label, ch, f]) => (
          <button
            key={label}
            type="button"
            aria-label={label}
            onClick={() => zoomAt(size.w / 2, size.h / 2, f)}
            className="flex size-11 items-center justify-center rounded-full border border-[#262626] bg-[#0A0A0A]/90 text-lg text-[#EDEDED] hover:bg-[#141414]"
          >
            {ch}
          </button>
        ))}
        <button
          type="button"
          aria-label="Fit to screen"
          onClick={() => {
            const v = fit(graph, size.w, size.h);
            viewRef.current = v;
            setView(v);
          }}
          className="flex size-11 items-center justify-center rounded-full border border-[#262626] bg-[#0A0A0A]/90 text-xs text-[#EDEDED] hover:bg-[#141414]"
        >
          Fit
        </button>
      </div>
    </div>
  );
}
