import { describe, expect, it } from "vitest";
import { boundsOf, buildGraph, layoutGraph, mulberry32, neighbourhood, nodeRadius, subGraph } from "./graph";
import type { NoteEdge, NoteType } from "@/lib/data/types";

const note = (id: string, type: NoteType = "quick") => ({ id, title: `Note ${id}`, type });
const edge = (a: string, b: string, count = 1): NoteEdge => ({ from_note_id: a, to_note_id: b, count });

describe("buildGraph", () => {
  it("keeps only linked notes, counts distinct neighbours and drops self and dangling edges", () => {
    const g = buildGraph([note("a"), note("b"), note("c"), note("lonely")], [edge("a", "b"), edge("b", "a"), edge("a", "c"), edge("a", "a"), edge("a", "ghost")]);
    expect(g.nodes.map((n) => n.id)).toEqual(["a", "b", "c"]);
    expect(g.nodes.find((n) => n.id === "a")!.degree).toBe(2);
    expect(g.nodes.find((n) => n.id === "b")!.degree).toBe(1);
    expect(g.edges).toHaveLength(3);
  });
  it("can include isolated notes", () => {
    expect(buildGraph([note("a"), note("z")], [], { includeIsolated: true }).nodes).toHaveLength(2);
  });
  it("names an untitled note", () => {
    expect(buildGraph([{ id: "a", title: "  ", type: "quick" }, note("b")], [edge("a", "b")]).nodes[0].title).toBe("Untitled");
  });
});

describe("neighbourhood / subGraph", () => {
  const edges = [edge("a", "b"), edge("b", "c"), edge("c", "d"), edge("e", "a")].map((e) => ({ source: e.from_note_id, target: e.to_note_id }));
  it("walks links in both directions up to the depth", () => {
    expect([...neighbourhood(edges, "a", 1)].sort()).toEqual(["a", "b", "e"]);
    expect([...neighbourhood(edges, "a", 2)].sort()).toEqual(["a", "b", "c", "e"]);
    expect([...neighbourhood(edges, "a", 0)]).toEqual(["a"]);
    expect([...neighbourhood(edges, "zzz", 2)]).toEqual(["zzz"]);
  });
  it("cuts a sub graph and recomputes degrees", () => {
    const g = buildGraph([note("a"), note("b"), note("c"), note("d")], [edge("a", "b"), edge("b", "c"), edge("c", "d")]);
    const s = subGraph(g, new Set(["a", "b", "c"]));
    expect(s.nodes.map((n) => n.id)).toEqual(["a", "b", "c"]);
    expect(s.edges).toHaveLength(2);
    expect(s.nodes.find((n) => n.id === "c")!.degree).toBe(1);
  });
});

function ring(n: number) {
  const notes = Array.from({ length: n }, (_, i) => note(`n${String(i).padStart(4, "0")}`));
  const edges = notes.map((x, i) => edge(x.id, notes[(i + 1) % n].id));
  return buildGraph(notes, edges);
}

describe("layoutGraph", () => {
  it("is deterministic for the same seed and differs for another", () => {
    const a = layoutGraph(ring(40), { seed: 7 });
    const b = layoutGraph(ring(40), { seed: 7 });
    const c = layoutGraph(ring(40), { seed: 8 });
    expect(a.nodes.map((n) => [n.x, n.y])).toEqual(b.nodes.map((n) => [n.x, n.y]));
    expect(a.nodes.map((n) => [n.x, n.y])).not.toEqual(c.nodes.map((n) => [n.x, n.y]));
  });
  it("gives finite, separated positions", () => {
    const g = layoutGraph(ring(60), { seed: 1 });
    for (const n of g.nodes) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
    }
    let min = Infinity;
    for (let i = 0; i < g.nodes.length; i++) {
      for (let j = i + 1; j < g.nodes.length; j++) min = Math.min(min, Math.hypot(g.nodes[i].x - g.nodes[j].x, g.nodes[i].y - g.nodes[j].y));
    }
    expect(min).toBeGreaterThan(3);
  });
  it("pulls linked nodes closer than unlinked ones", () => {
    const g = layoutGraph(ring(30), { seed: 3 });
    const pos = new Map(g.nodes.map((n) => [n.id, n]));
    const d = (a: string, b: string) => Math.hypot(pos.get(a)!.x - pos.get(b)!.x, pos.get(a)!.y - pos.get(b)!.y);
    const linked = g.edges.reduce((s, e) => s + d(e.source, e.target), 0) / g.edges.length;
    const far = d(g.nodes[0].id, g.nodes[15].id);
    expect(linked).toBeLessThan(far);
  });
  it("keeps a pinned node at the origin", () => {
    const g = layoutGraph(ring(12), { seed: 2, pin: "n0003" });
    const c = g.nodes.find((n) => n.id === "n0003")!;
    expect([c.x, c.y]).toEqual([0, 0]);
  });
  it("handles empty, single and stacked nodes", () => {
    expect(layoutGraph({ nodes: [], edges: [] }).nodes).toEqual([]);
    const one = layoutGraph(buildGraph([note("a")], [], { includeIsolated: true }));
    expect(Number.isFinite(one.nodes[0].x)).toBe(true);
  });
  it("lays out about 1,000 nodes quickly", () => {
    const notes = Array.from({ length: 1000 }, (_, i) => note(`n${String(i).padStart(4, "0")}`));
    const rand = mulberry32(5);
    const edges: NoteEdge[] = [];
    for (let i = 1; i < 1000; i++) edges.push(edge(notes[i].id, notes[Math.floor(rand() * i)].id));
    const g = buildGraph(notes, edges);
    const t = Date.now();
    layoutGraph(g, { seed: 1 });
    expect(Date.now() - t).toBeLessThan(4000);
    const b = boundsOf(g.nodes);
    expect(Number.isFinite(b.maxX - b.minX)).toBe(true);
  });
});

describe("misc", () => {
  it("mulberry32 repeats for a seed", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
  it("nodeRadius grows with degree but is capped", () => {
    expect(nodeRadius(0)).toBeLessThan(nodeRadius(4));
    expect(nodeRadius(100000)).toBeLessThanOrEqual(14);
  });
  it("boundsOf an empty list is a unit box", () => {
    expect(boundsOf([])).toEqual({ minX: -1, minY: -1, maxX: 1, maxY: 1 });
  });
});
