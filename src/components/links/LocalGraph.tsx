"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { buildGraph, layoutGraph, neighbourhood, subGraph } from "@/lib/links/graph";
import { GraphView } from "./GraphView";
import { noteHrefFor } from "./LinkPreview";
import { useGraphData } from "./useGraphData";

/** The note, what it links to and what links to it, to depth 1 or 2. Tap a node to open that note. */
export function LocalGraph(props: { noteId: string; height?: number | string; className?: string }) {
  const data = useGraphData();
  const router = useRouter();
  const [depth, setDepth] = useState<1 | 2>(2);

  const graph = useMemo(() => {
    if (data.status !== "ready") return null;
    const all = buildGraph(data.notes, data.edges);
    if (!all.nodes.some((n) => n.id === props.noteId)) {
      // A note with no links yet: just itself.
      const me = data.notes.find((n) => n.id === props.noteId);
      return me ? layoutGraph(buildGraph([me], [], { includeIsolated: true }), { seed: 1 }) : null;
    }
    const near = subGraph(all, neighbourhood(all.edges, props.noteId, depth));
    return layoutGraph(near, { seed: 1, pin: props.noteId, linkDistance: 80 });
  }, [data, props.noteId, depth]);

  return (
    <div className={`flex flex-col gap-2 ${props.className ?? ""}`} data-testid="local-graph">
      <div className="flex items-center gap-2">
        <span className="text-xs text-[#9A9A9A]">
          {graph ? `${graph.nodes.length} ${graph.nodes.length === 1 ? "note" : "notes"}, ${graph.edges.length} ${graph.edges.length === 1 ? "link" : "links"}` : "Loading…"}
        </span>
        <div role="group" aria-label="Graph depth" className="ml-auto flex gap-0.5 rounded-xl border border-[#1F1F1F] bg-[#0D0D0D] p-[3px]">
          {([1, 2] as const).map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={depth === d}
              onClick={() => setDepth(d)}
              className={`flex h-9 min-w-11 items-center justify-center rounded-lg px-3 text-[13px] font-medium ${
                depth === d ? "bg-[#1C1C1C] text-white" : "text-[#9A9A9A] hover:text-white"
              }`}
            >
              {d === 1 ? "Direct" : "Depth 2"}
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-[#1C1C1C] bg-black" style={{ height: props.height ?? 320 }}>
        {graph ? (
          <GraphView
            key={`${props.noteId}-${depth}`}
            graph={graph}
            centreId={props.noteId}
            className="h-full w-full"
            onOpen={(id) => {
              if (id === props.noteId) return;
              void noteHrefFor(id).then((href) => router.push(href));
            }}
          />
        ) : data.status === "error" ? (
          <p className="m-0 p-4 text-sm text-[#9A9A9A]">Could not load the graph.</p>
        ) : null}
      </div>
    </div>
  );
}
