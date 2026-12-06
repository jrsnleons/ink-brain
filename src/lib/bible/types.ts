// Contract for Bible features. Text always comes from bolls.life, through our own
// server route (GET {API_BASE}/api/bible/passage?t=NKJV&b=43&c=3&v1=16&v2=17).
import type { BibleTranslation, VerseRefInput } from "@/lib/data/types";

export type { BibleTranslation };

export const TRANSLATIONS: { id: BibleTranslation; label: string }[] = [
  { id: "KJV", label: "King James Version" },
  { id: "NKJV", label: "New King James Version" },
  { id: "NIV", label: "New International Version" },
  { id: "ESV", label: "English Standard Version" },
  { id: "NLT", label: "New Living Translation" },
];

/** A reference found in free text, with where it was found. */
export type FoundRef = VerseRefInput & { index: number; length: number; raw: string };

export type PassageVerse = { verse: number; text: string };

export type Passage = {
  ref: VerseRefInput;
  translation: BibleTranslation;
  /** e.g. "John 3:16–17" */
  label: string;
  verses: PassageVerse[];
};
