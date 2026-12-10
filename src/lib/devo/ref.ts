// Turn a devotional's passage reference ("Philippians 3:4-11", "John 3:16-4:2",
// "Romans 8:28, 31", "Psalm 23") into per-chapter ranges the Bible logic can fetch.
import type { VerseRefInput } from "@/lib/data/types";
import { getBook, findBookId } from "@/lib/bible/books";
import { END_OF_CHAPTER, findVerseRefs } from "@/lib/bible/parse";

const DASH = "[-\\u2010-\\u2015\\u2212]";
const MAX_REFS = 12;

function chapterRange(book: number, from: number, to: number): VerseRefInput[] {
  const info = getBook(book);
  if (!info) return [];
  const out: VerseRefInput[] = [];
  for (let c = Math.max(1, from); c <= Math.min(to, info.chapters); c++) {
    out.push({ book, chapter: c, verse_from: 1, verse_to: END_OF_CHAPTER });
  }
  return out;
}

/** One segment that starts with a book name (or a bare reference that inherits `book`). */
function parseSegment(seg: string, inherit: number | null): { refs: VerseRefInput[]; book: number | null } {
  const text = seg.trim();
  const named = /^((?:[1-3]|I{1,3}|First|Second|Third|1st|2nd|3rd)?\s*[A-Za-z][A-Za-z. ]*?)\s*(\d.*)$/.exec(text);
  let book: number | null = null;
  let rest = text;
  if (named) {
    const id = findBookId(named[1]);
    if (id) {
      book = id;
      rest = named[2];
    }
  }
  if (book === null) {
    if (inherit === null || !/^\d/.test(text)) return { refs: [], book: inherit };
    book = inherit;
  }
  const info = getBook(book);
  if (!info) return { refs: [], book: inherit };

  // 3:16-4:2  (verse range across chapters)
  const cross = new RegExp(`^(\\d{1,3})\\s*:\\s*(\\d{1,3})\\s*${DASH}\\s*(\\d{1,3})\\s*:\\s*(\\d{1,3})$`).exec(rest);
  if (cross) {
    const [c1, v1, c2, v2] = cross.slice(1).map(Number);
    if (c2 < c1 || c1 > info.chapters) return { refs: [], book };
    const out: VerseRefInput[] = [{ book, chapter: c1, verse_from: v1, verse_to: END_OF_CHAPTER }];
    out.push(...chapterRange(book, c1 + 1, c2 - 1));
    if (c2 > c1 && c2 <= info.chapters) out.push({ book, chapter: c2, verse_from: 1, verse_to: v2 });
    return { refs: out, book };
  }
  // 1-2  (chapter range, multi-chapter books)
  const chapters = new RegExp(`^(\\d{1,3})\\s*${DASH}\\s*(\\d{1,3})$`).exec(rest);
  if (chapters && info.chapters > 1) {
    return { refs: chapterRange(book, Number(chapters[1]), Number(chapters[2])), book };
  }
  // Everything else: single chapter forms, ranges and comma lists.
  const found = findVerseRefs(`${info.name} ${rest}`).map(({ book: b, chapter, verse_from, verse_to }) => ({
    book: b,
    chapter,
    verse_from,
    verse_to,
  }));
  return { refs: found, book };
}

/** Split a passage reference into fetchable ranges (empty when it cannot be understood). */
export function splitPassageRef(ref: string): VerseRefInput[] {
  const out: VerseRefInput[] = [];
  let book: number | null = null;
  for (const seg of ref.split(/\s*;\s*|\s+and\s+|\s*&\s*/i)) {
    if (!seg.trim()) continue;
    const r = parseSegment(seg, book);
    book = r.book;
    out.push(...r.refs);
    if (out.length >= MAX_REFS) break;
  }
  return out.slice(0, MAX_REFS);
}
