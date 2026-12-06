import type { VerseRefInput } from "@/lib/data/types";
import { findVerseRefs } from "./parse";

// Curated, well-known encouraging passages. References only, no text.
export const VOTD_REFS: readonly string[] = [
  "Lamentations 3:22-23", "John 3:16", "Psalm 23:1-3", "Psalm 46:1", "Psalm 46:10", "Isaiah 41:10",
  "Jeremiah 29:11", "Philippians 4:6-7", "Philippians 4:13", "Romans 8:28", "Romans 8:38-39", "Proverbs 3:5-6",
  "Joshua 1:9", "Matthew 11:28-30", "Matthew 6:33", "Matthew 6:34", "Psalm 27:1", "Psalm 34:8",
  "Psalm 37:4", "Psalm 55:22", "Psalm 91:1-2", "Psalm 94:19", "Psalm 118:24", "Psalm 119:105",
  "Psalm 121:1-2", "Psalm 139:13-14", "Psalm 145:18", "Isaiah 26:3", "Isaiah 40:28-31", "Isaiah 43:1-2",
  "Isaiah 54:10", "Isaiah 55:8-9", "Jeremiah 17:7-8", "Jeremiah 31:3", "Zephaniah 3:17", "Micah 6:8",
  "Habakkuk 3:19", "Nahum 1:7", "Deuteronomy 31:6", "Deuteronomy 33:27", "Exodus 14:14", "Numbers 6:24-26",
  "Joshua 24:15", "1 Samuel 16:7", "2 Chronicles 7:14", "Nehemiah 8:10", "Job 19:25", "Psalm 16:11",
  "Psalm 18:2", "Psalm 19:14", "Psalm 30:5", "Psalm 32:8", "Psalm 40:1-3", "Psalm 62:5-6",
  "Psalm 73:26", "Psalm 90:12", "Psalm 103:1-5", "Psalm 107:1", "Psalm 130:5", "Psalm 143:8",
  "Proverbs 16:3", "Proverbs 18:10", "Proverbs 4:23", "Ecclesiastes 3:1", "Matthew 5:14-16", "Matthew 7:7-8",
  "Matthew 28:20", "Mark 11:24", "Luke 1:37", "Luke 12:6-7", "John 1:5", "John 8:12",
  "John 10:10", "John 14:1-3", "John 14:6", "John 14:27", "John 15:5", "John 15:12-13",
  "John 16:33", "Acts 1:8", "Romans 5:1-2", "Romans 5:8", "Romans 8:1", "Romans 8:31",
  "Romans 12:1-2", "Romans 12:12", "Romans 15:13", "1 Corinthians 10:13", "1 Corinthians 13:4-7", "1 Corinthians 15:58",
  "2 Corinthians 4:16-18", "2 Corinthians 5:7", "2 Corinthians 5:17", "2 Corinthians 12:9", "Galatians 2:20", "Galatians 5:22-23",
  "Galatians 6:9", "Ephesians 2:8-10", "Ephesians 3:20", "Ephesians 6:10-11", "Philippians 1:6", "Philippians 4:8",
  "Philippians 4:19", "Colossians 3:12-14", "Colossians 3:23", "1 Thessalonians 5:16-18", "2 Timothy 1:7", "Hebrews 4:16",
  "Hebrews 11:1", "Hebrews 12:1-2", "Hebrews 13:5-6", "Hebrews 13:8", "James 1:2-4", "James 1:5",
  "James 4:8", "1 Peter 5:6-7", "1 Peter 2:9", "2 Peter 3:9", "1 John 1:9", "1 John 3:1",
  "1 John 4:18-19", "Revelation 21:4", "Revelation 3:20", "Psalm 100:1-5", "Isaiah 9:6", "Luke 2:10-11",
];

function resolve(s: string): VerseRefInput {
  const r = findVerseRefs(s)[0];
  if (!r) throw new Error(`Bad verse-of-the-day reference: ${s}`);
  return { book: r.book, chapter: r.chapter, verse_from: r.verse_from, verse_to: r.verse_to };
}

let resolved: VerseRefInput[] | null = null;

export function votdList(): VerseRefInput[] {
  resolved ??= VOTD_REFS.map(resolve);
  return resolved;
}

/** Day of year (1..366) in the date's own (local) calendar, so it flips at local midnight. */
export function dayOfYear(date: Date): number {
  const start = Date.UTC(date.getFullYear(), 0, 0);
  const now = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((now - start) / 86_400_000);
}

/** Deterministic verse of the day: same for everyone on the same calendar day, changes daily. */
export function verseOfTheDay(date: Date): VerseRefInput {
  const list = votdList();
  // Mix in the year so the same day of year does not always show the same verse.
  const idx = (dayOfYear(date) - 1 + (date.getFullYear() % 7) * 17) % list.length;
  return { ...list[(idx + list.length) % list.length] };
}
