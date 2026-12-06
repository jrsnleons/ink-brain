export type PaperId = "sepia" | "white" | "black";
/** "lined" is kept only so notes saved with it still load (the DB allows it); it is no longer offered and draws as dotted. */
export type PatternId = "lined" | "dotted" | "grid" | "blank";
/** The patterns a person can choose. */
export type PickablePattern = Exclude<PatternId, "lined">;

export interface Paper {
  id: PaperId;
  label: string;
  page: string;
  ink: string;
  rule: string;
  accent: string;
}

export const PAPERS: Record<PaperId, Paper> = {
  sepia: { id: "sepia", label: "Sepia", page: "#F3E9D2", ink: "#3B2A18", rule: "#E0D0B0", accent: "#8A4A1F" },
  white: { id: "white", label: "White", page: "#FFFFFF", ink: "#1E2B47", rule: "#E6E2D8", accent: "#6D4FC2" },
  black: { id: "black", label: "Black", page: "#0B0B0C", ink: "#ECE6D6", rule: "#1F1F23", accent: "#B9A2FF" },
};

export const PATTERNS: ReadonlyArray<{ id: PickablePattern; label: string }> = [
  { id: "dotted", label: "Dotted" },
  { id: "grid", label: "Grid" },
  { id: "blank", label: "Blank" },
];

/** The pattern to actually draw: stored "lined" notes are shown dotted. Use this everywhere a pattern is painted or previewed. */
export function effectivePattern(p: PatternId): PickablePattern {
  return p === "lined" ? "dotted" : p;
}
