// Pure graph helpers: build nodes/edges from notes and links, pick a neighbourhood, and lay it out with a small
// deterministic force simulation (seeded, grid-accelerated repulsion, so ~1,000 nodes lay out in well under a second).
import type { Note, NoteEdge, NoteType } from "@/lib/data/types";

export type GraphNode = {
  id: string;
  title: string;
  type: NoteType;
  /** Number of distinct neighbours. Drives the node size. */
  degree: number;
  x: number;
  y: number;
};
export type GraphEdge = { source: string; target: string; count: number };
export type Graph = { nodes: GraphNode[]; edges: GraphEdge[] };

/** Nodes for notes that have at least one link, plus every edge between them (self links dropped). */
export function buildGraph(notes: Pick<Note, "id" | "title" | "type">[], edges: NoteEdge[], opts: { includeIsolated?: boolean } = {}): Graph {
  const byId = new Map(notes.map((n) => [n.id, n]));
  const neighbours = new Map<string, Set<string>>();
  const out: GraphEdge[] = [];
  for (const e of edges) {
    if (e.from_note_id === e.to_note_id || !byId.has(e.from_note_id) || !byId.has(e.to_note_id)) continue;
    out.push({ source: e.from_note_id, target: e.to_note_id, count: e.count });
    for (const [a, b] of [[e.from_note_id, e.to_note_id], [e.to_note_id, e.from_note_id]] as const) {
      const set = neighbours.get(a) ?? new Set<string>();
      set.add(b);
      neighbours.set(a, set);
    }
  }
  const ids = opts.includeIsolated ? notes.map((n) => n.id) : [...neighbours.keys()];
  const nodes = ids
    .map((id) => byId.get(id)!)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((n): GraphNode => ({ id: n.id, title: n.title.trim() || "Untitled", type: n.type, degree: neighbours.get(n.id)?.size ?? 0, x: 0, y: 0 }));
  return { nodes, edges: out };
}

/** Ids within `depth` hops of the centre, following links in either direction. The centre is always included. */
export function neighbourhood(edges: Pick<GraphEdge, "source" | "target">[], centre: string, depth: number): Set<string> {
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    (adj.get(e.source) ?? adj.set(e.source, []).get(e.source)!).push(e.target);
    (adj.get(e.target) ?? adj.set(e.target, []).get(e.target)!).push(e.source);
  }
  const seen = new Set([centre]);
  let frontier = [centre];
  for (let d = 0; d < depth && frontier.length > 0; d++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const n of adj.get(id) ?? []) {
        if (seen.has(n)) continue;
        seen.add(n);
        next.push(n);
      }
    }
    frontier = next;
  }
  return seen;
}

/** The sub-graph of the given node ids. */
export function subGraph(g: Graph, keep: Set<string>): Graph {
  const nodes = g.nodes.filter((n) => keep.has(n.id));
  const ids = new Set(nodes.map((n) => n.id));
  const edges = g.edges.filter((e) => ids.has(e.source) && ids.has(e.target));
  const degree = new Map<string, Set<string>>();
  for (const e of edges) {
    (degree.get(e.source) ?? degree.set(e.source, new Set()).get(e.source)!).add(e.target);
    (degree.get(e.target) ?? degree.set(e.target, new Set()).get(e.target)!).add(e.source);
  }
  return { nodes: nodes.map((n) => ({ ...n, degree: degree.get(n.id)?.size ?? 0 })), edges };
}

/** Small seeded PRNG (mulberry32): the same seed always gives the same sequence. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type LayoutOptions = { seed?: number; iterations?: number; linkDistance?: number; repulsion?: number; pin?: string };

/**
 * Lays the nodes out in place (sets x and y) and returns the same graph. Deterministic for a given input and seed:
 * initial positions come from the seeded PRNG in node order; there is no other randomness.
 * `pin` keeps one node (the centre of a local graph) at the origin.
 */
export function layoutGraph(g: Graph, opts: LayoutOptions = {}): Graph {
  const n = g.nodes.length;
  if (n === 0) return g;
  const rand = mulberry32(opts.seed ?? 1);
  const iterations = opts.iterations ?? (n > 400 ? 160 : 260);
  const L = opts.linkDistance ?? 70;
  const K = opts.repulsion ?? 2600;
  const cutoff = L * 3.2;
  const radius = Math.sqrt(n) * L * 0.6;
  const index = new Map<string, number>();
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const vx = new Float64Array(n);
  const vy = new Float64Array(n);
  g.nodes.forEach((node, i) => {
    index.set(node.id, i);
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * radius;
    x[i] = Math.cos(a) * r;
    y[i] = Math.sin(a) * r;
  });
  const pinned = opts.pin !== undefined ? index.get(opts.pin) : undefined;
  if (pinned !== undefined) {
    x[pinned] = 0;
    y[pinned] = 0;
  }
  const links = g.edges.flatMap((e) => {
    const s = index.get(e.source);
    const t = index.get(e.target);
    return s === undefined || t === undefined ? [] : [[s, t, Math.min(3, 1 + Math.log2(e.count))] as const];
  });
  const cell = cutoff;

  for (let it = 0; it < iterations; it++) {
    const alpha = Math.pow(1 - it / iterations, 1.6) * 0.9 + 0.02;
    // Repulsion between nearby nodes, found with a uniform grid.
    const grid = new Map<number, number[]>();
    const key = (cx: number, cy: number) => cx * 73856093 ^ cy * 19349663;
    for (let i = 0; i < n; i++) {
      const k = key(Math.floor(x[i] / cell), Math.floor(y[i] / cell));
      const bucket = grid.get(k);
      if (bucket) bucket.push(i);
      else grid.set(k, [i]);
    }
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(x[i] / cell);
      const cy = Math.floor(y[i] / cell);
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        for (let gy = cy - 1; gy <= cy + 1; gy++) {
          const bucket = grid.get(key(gx, gy));
          if (!bucket) continue;
          for (const j of bucket) {
            if (j <= i) continue;
            let dx = x[i] - x[j];
            let dy = y[i] - y[j];
            let d2 = dx * dx + dy * dy;
            if (d2 > cutoff * cutoff) continue;
            if (d2 < 1) {
              // Exactly stacked: nudge apart in a direction taken from the indices (no randomness).
              dx = ((i * 7 + j * 13) % 11) - 5 || 1;
              dy = ((i * 5 + j * 3) % 7) - 3 || 1;
              d2 = dx * dx + dy * dy;
            }
            const d = Math.sqrt(d2);
            const f = (K / d2) * alpha;
            vx[i] += (dx / d) * f;
            vy[i] += (dy / d) * f;
            vx[j] -= (dx / d) * f;
            vy[j] -= (dy / d) * f;
          }
        }
      }
    }
    // Springs along links.
    for (const [s, t, w] of links) {
      const dx = x[t] - x[s];
      const dy = y[t] - y[s];
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = ((d - L) / d) * 0.12 * w * alpha;
      vx[s] += dx * f;
      vy[s] += dy * f;
      vx[t] -= dx * f;
      vy[t] -= dy * f;
    }
    // Gentle pull to the centre keeps separate clusters on screen.
    for (let i = 0; i < n; i++) {
      vx[i] -= x[i] * 0.012 * alpha;
      vy[i] -= y[i] * 0.012 * alpha;
      const sp = Math.hypot(vx[i], vy[i]);
      const max = 60;
      if (sp > max) {
        vx[i] = (vx[i] / sp) * max;
        vy[i] = (vy[i] / sp) * max;
      }
      x[i] += vx[i];
      y[i] += vy[i];
      vx[i] *= 0.55;
      vy[i] *= 0.55;
    }
    if (pinned !== undefined) {
      x[pinned] = 0;
      y[pinned] = 0;
      vx[pinned] = 0;
      vy[pinned] = 0;
    }
  }
  g.nodes.forEach((node, i) => {
    node.x = Math.round(x[i] * 100) / 100;
    node.y = Math.round(y[i] * 100) / 100;
  });
  return g;
}

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

export function boundsOf(nodes: Pick<GraphNode, "x" | "y">[]): Bounds {
  if (nodes.length === 0) return { minX: -1, minY: -1, maxX: 1, maxY: 1 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x);
    maxY = Math.max(maxY, n.y);
  }
  return { minX, minY, maxX, maxY };
}

/** Node radius in graph units: grows slowly with the number of links. */
export const nodeRadius = (degree: number): number => 4 + Math.min(10, Math.sqrt(degree) * 2.2);
