"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { getKnowledgeStore, getStore, type Note, type NoteEdge } from "@/lib/data";

export type GraphData = { status: "loading" | "ready" | "error"; notes: Note[]; edges: NoteEdge[] };

/** All notes and every note-to-note link edge. */
export function useGraphData(): GraphData {
  const { status: auth } = useAuth();
  const [state, setState] = useState<GraphData>({ status: "loading", notes: [], edges: [] });
  useEffect(() => {
    if (auth === "loading") return;
    let cancelled = false;
    Promise.all([getStore().listNotes(), getKnowledgeStore().listNoteEdges()])
      .then(([notes, edges]) => !cancelled && setState({ status: "ready", notes, edges }))
      .catch((err) => {
        console.error("graph failed", err);
        if (!cancelled) setState({ status: "error", notes: [], edges: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [auth]);
  return state;
}
