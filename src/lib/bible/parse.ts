import type { VerseRefInput } from "@/lib/data/types";
import { allAliasSpellings, findBookId, getBook } from "./books";
import type { FoundRef } from "./types";

/**
 * Sentinel for `verse_to` meaning "to the end of the chapter". A whole-chapter
 * reference such as "Psalm 23" is { verse_from: 1, verse_to: END_OF_CHAPTER }.
 */
export const END_OF_CHAPTER = 999;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// "1 Cor" -> "1\s*Cor" : spaces are optional or repeated; a trailing dot is allowed after the name.
const BOOK_RE_SRC = allAliasSpellings()
  .map(({ spelling }) => escapeRe(spelling).replace(/ /g, "\\s*"))
  .join("|");

const DASH = "[-\\u2010-\\u2015\\u2212]";
const NUM = "(\\d{1,3})";

// book  chapter  [ : verse [-verse] (, verse [-verse])* ]
const REF_SRC =
  `(?<![A-Za-z0-9])(${BOOK_RE_SRC})(?![A-Za-z])\\.?\\s*${NUM}` +
  `(?:\\s*[:.]\\s*${NUM}(?:\\s*${DASH}\\s*${NUM})?` +
  `((?:\\s*,\\s*\\d{1,3}(?:\\s*${DASH}\\s*\\d{1,3})?)*))?` +
  `(?![A-Za-z0-9])`;

function parseTail(tail: string): [number, number][] {
  const out: [number, number][] = [];
  const re = new RegExp(`(\\d{1,3})(?:\\s*${DASH}\\s*(\\d{1,3}))?`, "g");
  for (const m of tail.matchAll(re)) {
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    out.push([a, b >= a ? b : a]);
  }
  return out;
}

/**
 * Find Bible references in free text. Handles "John 3:16", "Jn 3:16-18",
 * "1 Cor 13:4–7", "Romans 8:28,31" (two refs), "Ps 23" (whole chapter, verse_to
 * = END_OF_CHAPTER), "Gen. 1:1", "John 3 : 16" and en/em dashes.
 *
 * Chapter-only references ("Job 3", "Mark 5") are only accepted when the book
 * name starts with a capital letter, so "my job 3 times" is not a reference.
 * Chapters are validated against the book's chapter count. For one-chapter
 * books a bare number is a verse ("Jude 5" = Jude 1:5).
 */
export function findVerseRefs(text: string): FoundRef[] {
  const found: FoundRef[] = [];
  const re = new RegExp(REF_SRC, "gi");
  for (const m of text.matchAll(re)) {
    const bookName = m[1];
    const id = findBookId(bookName);
    if (!id) continue;
    const book = getBook(id);
    if (!book) continue;
    const n = Number(m[2]);
    const hasColon = m[3] !== undefined;
    const base = { index: m.index ?? 0, length: m[0].length, raw: m[0] };

    if (!hasColon) {
      const firstLetter = bookName.match(/[A-Za-z]/)?.[0] ?? "";
      if (!firstLetter || firstLetter !== firstLetter.toUpperCase()) continue;
      if (book.chapters === 1) {
        if (n < 1) continue;
        found.push({ ...base, book: id, chapter: 1, verse_from: n, verse_to: n });
        continue;
      }
      if (n < 1 || n > book.chapters) continue;
      found.push({ ...base, book: id, chapter: n, verse_from: 1, verse_to: END_OF_CHAPTER });
      continue;
    }

    if (n < 1 || n > book.chapters) continue;
    const v1 = Number(m[3]);
    if (v1 < 1) continue;
    const v2 = m[4] ? Number(m[4]) : v1;
    const ranges: [number, number][] = [[v1, v2 >= v1 ? v2 : v1], ...parseTail(m[5] ?? "")];
    for (const [a, b] of ranges) {
      if (a < 1) continue;
      found.push({ ...base, book: id, chapter: n, verse_from: a, verse_to: b });
    }
  }
  return found;
}

/** "John 3:16–17", "John 3:16", "Psalm 23" (whole chapter), "Psalm 23:5–end". */
export function formatRef(ref: VerseRefInput): string {
  const book = getBook(ref.book);
  const name = book ? (book.display ?? book.name) : `Book ${ref.book}`;
  if (ref.verse_from <= 1 && ref.verse_to >= END_OF_CHAPTER) return `${name} ${ref.chapter}`;
  if (ref.verse_to >= END_OF_CHAPTER) return `${name} ${ref.chapter}:${ref.verse_from}–end`;
  if (ref.verse_to <= ref.verse_from) return `${name} ${ref.chapter}:${ref.verse_from}`;
  return `${name} ${ref.chapter}:${ref.verse_from}–${ref.verse_to}`;
}
