"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { PageTitle } from "@/components/shell/Placeholder";
import { TYPE_COLOR, TYPE_LABEL } from "@/components/search/format";
import { getKnowledgeStore, type NoteType } from "@/lib/data";
import { buildGraph, layoutGraph } from "@/lib/links/graph";
import { GraphView } from "./GraphView";
import { LocalGraph } from "./LocalGraph";
import { noteHrefFor } from "./LinkPreview";
import { useGraphData } from "./useGraphData";

const TYPES: NoteType[] = ["journal", "quick", "freeform", "video", "devotional", "webclip"];

/** /graph/ : every note with at least one link. /graph/?note=<id> : that note's neighbourhood. */
export function GraphPage() {
  const params = useSearchParams();
  const router = useRouter();
  const centre = params.get("note");
  const data = useGraphData();
  const [types, setTypes] = useState<Set<NoteType>>(new Set());
  const [tags, setTags] = useState<{ id: string; name: string }[]>([]);
  const [tag, setTag] = useState("");
  const [tagNotes, setTagNotes] = useState<Set<string> | null>(null);

  useEffect(() => {
    getKnowledgeStore()
      .listTags()
      .then((t) => setTags(t.filter((x) => x.count > 0).map((x) => ({ id: x.id, name: x.name }))))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!tag) return;
    let cancelled = false;
    getKnowledgeStore()
      .listBlocksByTag(tag)
      .then((b) => !cancelled && setTagNotes(new Set(b.map((x) => x.note_id))))
      .catch(() => !cancelled && setTagNotes(new Set()));
    return () => {
      cancelled = true;
    };
  }, [tag]);

  const graph = useMemo(() => {
    if (data.status !== "ready" || centre) return null;
    return layoutGraph(buildGraph(data.notes, data.edges), { seed: 1 });
  }, [data, centre]);

  // Filters dim instead of removing, so the shape of the graph stays put.
  const dim = useMemo(() => {
    const out = new Set<string>();
    if (!graph) return out;
    for (const n of graph.nodes) {
      if ((types.size > 0 && !types.has(n.type)) || (tag && tagNotes && !tagNotes.has(n.id))) out.add(n.id);
    }
    return out;
  }, [graph, types, tag, tagNotes]);

  const present = useMemo(() => new Set(graph?.nodes.map((n) => n.type) ?? []), [graph]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4" data-testid="graph-page">
      <PageTitle>{centre ? "Note graph" : "Graph"}</PageTitle>
      {centre ? (
        <LocalGraph noteId={centre} height="calc(100dvh - 220px)" />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter graph">
            {TYPES.filter((t) => present.has(t)).map((t) => {
              const on = types.has(t);
              return (
                <button
                  key={t}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setTypes((s) => {
                    const n = new Set(s);
                    if (n.has(t)) n.delete(t);
                    else n.add(t);
                    return n;
                  })}
                  className={`flex h-11 items-center gap-2 rounded-full border px-3.5 text-sm font-medium ${
                    on ? "border-accent bg-accent text-on-accent" : "border-border-strong bg-surface text-text"
                  }`}
                >
                  <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: TYPE_COLOR[t] }} />
                  {TYPE_LABEL[t]}
                </button>
              );
            })}
            {tags.length > 0 && (
              <select
                aria-label="Filter by tag"
                value={tag}
                onChange={(e) => {
                  setTag(e.target.value);
                  if (!e.target.value) setTagNotes(null);
                }}
                className="h-11 rounded-full border border-border-strong bg-surface px-3.5 text-sm text-text"
              >
                <option value="">Any tag</option>
                {tags.map((t) => (
                  <option key={t.id} value={t.id}>
                    #{t.name}
                  </option>
                ))}
              </select>
            )}
            {graph && (
              <span className="ml-auto text-[13px] text-text-muted" data-testid="graph-count">
                {graph.nodes.length} {graph.nodes.length === 1 ? "note" : "notes"}, {graph.edges.length} {graph.edges.length === 1 ? "link" : "links"}
              </span>
            )}
          </div>
          <div className="min-h-[360px] flex-1 overflow-hidden rounded-2xl border border-border bg-black" style={{ height: "calc(100dvh - 260px)" }}>
            {graph && graph.nodes.length > 0 ? (
              <GraphView key={graph.nodes.length} graph={graph} dim={dim} className="h-full w-full" onOpen={(id) => void noteHrefFor(id).then((h) => router.push(h))} />
            ) : (
              <p className="m-0 p-6 text-sm text-text-muted" data-testid="graph-empty">
                {data.status === "loading" ? "Loading…" : data.status === "error" ? "Could not load the graph." : "No links yet. Type [[ in a paragraph to link one note to another."}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
