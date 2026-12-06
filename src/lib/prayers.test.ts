import { describe, expect, it } from "vitest";
import type { Prayer } from "@/lib/data/types";
import { answeredThisYear, groupAnsweredByMonth, waitedDays, waitedLabel, yearsAgo } from "./prayers";

const prayer = (id: string, created: string, answered: string | null): Prayer => ({
  id,
  block_id: null,
  text: id,
  category: null,
  status: answered ? "answered" : "open",
  answered_at: answered,
  answer_note: null,
  prayed_count: 0,
  created_at: created,
  updated_at: created,
});

describe("prayer helpers", () => {
  it("counts the days waited", () => {
    const p = prayer("a", "2026-10-20T12:00:00Z", "2026-11-30T12:00:00Z");
    expect(waitedDays(p)).toBe(41);
    expect(waitedLabel(41)).toBe("41 days");
    expect(waitedLabel(1)).toBe("1 day");
    expect(waitedDays(prayer("b", "2026-10-20T12:00:00Z", null))).toBeNull();
  });
  it("groups answered prayers by month, newest first", () => {
    const list = [
      prayer("a", "2026-01-01T12:00:00Z", "2026-11-30T12:00:00Z"),
      prayer("b", "2026-01-01T12:00:00Z", "2026-12-03T12:00:00Z"),
      prayer("c", "2026-01-01T12:00:00Z", "2026-11-05T12:00:00Z"),
      prayer("open", "2026-01-01T12:00:00Z", null),
    ];
    const groups = groupAnsweredByMonth(list);
    expect(groups.map((g) => g.items.map((p) => p.id))).toEqual([["b"], ["a", "c"]]);
    expect(groups[0].label).toBe("December 2026");
  });
  it("counts answers this year and years ago", () => {
    const now = new Date(2026, 11, 6);
    expect(answeredThisYear([prayer("a", "2025-01-01T12:00:00Z", "2026-03-03T12:00:00Z"), prayer("b", "2024-01-01T12:00:00Z", "2025-03-03T12:00:00Z")], now)).toBe(1);
    expect(yearsAgo("2024-12-06T12:00:00Z", now)).toBe("2 years ago");
    expect(yearsAgo("2025-12-06T12:00:00Z", now)).toBe("1 year ago");
  });
});
