import { Fragment, type ReactNode } from "react";
import type { NoteType, SearchHit } from "@/lib/data/types";

export const TYPE_LABEL: Record<NoteType, string> = {
  journal: "Journal",
  quick: "Quick note",
  freeform: "Freeform",
  video: "Watch & write",
  webclip: "Web clip",
  devotional: "Devotional",
};

/** Dot colour per note type (the design's dark-theme tag colours). */
export const TYPE_COLOR: Record<NoteType, string> = {
  journal: "#B9A2FF",
  quick: "#6FD6CB",
  freeform: "#E8B871",
  video: "#F59A8E",
  webclip: "#8CC4F2",
  devotional: "#D9B26F",
};

export type Filter = "all" | "journal" | "quick" | "freeform" | "video";

export const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "journal", label: "Journal" },
  { id: "quick", label: "Quick" },
  { id: "freeform", label: "Freeform" },
  { id: "video", label: "Watch & write" },
];

/** Private-use markers (U+E000 ... U+E001) in a snippet become <mark>. Real [[brackets]] are shown as written. */
export function Highlighted({ text }: { text: string }): ReactNode {
  const parts = text.split(/\uE000([\s\S]*?)\uE001/g);
  return parts.map((p, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded px-[3px] text-inherit" style={{ background: "#8A6D1AAA" }}>
        {p}
      </mark>
    ) : (
      <Fragment key={i}>{p}</Fragment>
    ),
  );
}

/** 1421 -> "23:41", 3725 -> "1:02:05". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export type NoteGroup = { note_id: string; note_title: string; note_type: NoteType; updated_at: string; hits: SearchHit[] };

/** Group hits by note, keeping the order in which each note first appears (best hit first). */
export function groupByNote(hits: SearchHit[]): NoteGroup[] {
  const map = new Map<string, NoteGroup>();
  for (const h of hits) {
    let g = map.get(h.note_id);
    if (!g) {
      g = { note_id: h.note_id, note_title: h.note_title, note_type: h.note_type, updated_at: h.updated_at, hits: [] };
      map.set(h.note_id, g);
    }
    g.hits.push(h);
  }
  return [...map.values()];
}

export const noteHref = (id: string, text = false) => `/note/?id=${encodeURIComponent(id)}${text ? "&view=text" : ""}`;
