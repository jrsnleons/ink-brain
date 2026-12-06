import type { Prayer } from "@/lib/data/types";
import { tagColor } from "@/lib/blocks";

const KNOWN: Record<string, string> = {
  family: "#F49AD0",
  school: "#C3C8D0",
  friends: "#8CC4F2",
  church: "#F2C46B",
  me: "#B9A2FF",
};

/** Chip colour for a prayer category (the design's colours for the common ones). */
export function categoryColor(name: string): string {
  return KNOWN[name.trim().toLowerCase()] ?? tagColor({ name, color: null });
}

/** "Dec 6", with the year when it is not the current one. */
export function shortDate(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

/** Whole days between asking and the answer, or null when the prayer is not answered. */
export function waitedDays(p: Pick<Prayer, "created_at" | "answered_at">): number | null {
  if (!p.answered_at) return null;
  const a = new Date(p.created_at).getTime();
  const b = new Date(p.answered_at).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

export function waitedLabel(days: number): string {
  if (days === 0) return "the same day";
  return days === 1 ? "1 day" : `${days} days`;
}

export type MonthGroup = { key: string; label: string; items: Prayer[] };

/** Answered prayers grouped by the month they were answered in, newest month first. */
export function groupAnsweredByMonth(prayers: Prayer[]): MonthGroup[] {
  const answered = prayers
    .filter((p) => p.status === "answered")
    .sort((a, b) => ((a.answered_at ?? a.updated_at) < (b.answered_at ?? b.updated_at) ? 1 : -1));
  const groups: MonthGroup[] = [];
  for (const p of answered) {
    const d = new Date(p.answered_at ?? p.updated_at);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    let g = groups.find((x) => x.key === key);
    if (!g) {
      g = { key, label: d.toLocaleDateString("en-US", { month: "long", year: "numeric" }), items: [] };
      groups.push(g);
    }
    g.items.push(p);
  }
  return groups;
}

export function answeredThisYear(prayers: Prayer[], now: Date = new Date()): number {
  return prayers.filter((p) => p.status === "answered" && new Date(p.answered_at ?? p.updated_at).getFullYear() === now.getFullYear())
    .length;
}

/** "n year(s) ago" for a note from an earlier year. */
export function yearsAgo(iso: string, now: Date = new Date()): string {
  const n = now.getFullYear() - new Date(iso).getFullYear();
  return n <= 1 ? "1 year ago" : `${n} years ago`;
}
