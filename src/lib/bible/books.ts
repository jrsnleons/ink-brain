// The 66 books of the Protestant canon. id 1..66 (Genesis = 1, Revelation = 66),
// matching bolls.life book numbers.

export type BibleBook = {
  id: number;
  /** Canonical name, e.g. "Psalms". */
  name: string;
  /** Name used when printing a reference, e.g. "Psalm" (falls back to name). */
  display?: string;
  chapters: number;
  /** Extra spellings/abbreviations, matched case-insensitively. Dots and spacing are tolerated. */
  aliases: string[];
};

const ORD: Record<number, string[]> = {
  1: ["1", "I", "1st", "First"],
  2: ["2", "II", "2nd", "Second"],
  3: ["3", "III", "3rd", "Third"],
};

/** Expand 1 + ["Cor","Corinthians"] into "1 Cor", "I Cor", "First Corinthians", ... */
function numbered(n: 1 | 2 | 3, bases: string[]): string[] {
  const out: string[] = [];
  for (const p of ORD[n]) for (const b of bases) out.push(`${p} ${b}`);
  return out;
}

export const BOOKS: BibleBook[] = [
  { id: 1, name: "Genesis", chapters: 50, aliases: ["Gen", "Ge", "Gn"] },
  { id: 2, name: "Exodus", chapters: 40, aliases: ["Exod", "Exo", "Ex"] },
  { id: 3, name: "Leviticus", chapters: 27, aliases: ["Lev", "Le", "Lv"] },
  { id: 4, name: "Numbers", chapters: 36, aliases: ["Num", "Nu", "Nm", "Nb"] },
  { id: 5, name: "Deuteronomy", chapters: 34, aliases: ["Deut", "Deu", "Dt"] },
  { id: 6, name: "Joshua", chapters: 24, aliases: ["Josh", "Jos", "Jsh"] },
  { id: 7, name: "Judges", chapters: 21, aliases: ["Judg", "Jdg", "Jg", "Jdgs"] },
  { id: 8, name: "Ruth", chapters: 4, aliases: ["Rth", "Ru"] },
  { id: 9, name: "1 Samuel", chapters: 31, aliases: numbered(1, ["Samuel", "Sam", "Sa", "Sm"]) },
  { id: 10, name: "2 Samuel", chapters: 24, aliases: numbered(2, ["Samuel", "Sam", "Sa", "Sm"]) },
  { id: 11, name: "1 Kings", chapters: 22, aliases: numbered(1, ["Kings", "Kgs", "Ki", "Kin"]) },
  { id: 12, name: "2 Kings", chapters: 25, aliases: numbered(2, ["Kings", "Kgs", "Ki", "Kin"]) },
  { id: 13, name: "1 Chronicles", chapters: 29, aliases: numbered(1, ["Chronicles", "Chron", "Chr", "Ch"]) },
  { id: 14, name: "2 Chronicles", chapters: 36, aliases: numbered(2, ["Chronicles", "Chron", "Chr", "Ch"]) },
  { id: 15, name: "Ezra", chapters: 10, aliases: ["Ezr"] },
  { id: 16, name: "Nehemiah", chapters: 13, aliases: ["Neh", "Ne"] },
  { id: 17, name: "Esther", chapters: 10, aliases: ["Esth", "Est", "Es"] },
  { id: 18, name: "Job", chapters: 42, aliases: ["Jb"] },
  { id: 19, name: "Psalms", display: "Psalm", chapters: 150, aliases: ["Psalm", "Psa", "Pss", "Ps", "Psm", "Pslm"] },
  { id: 20, name: "Proverbs", chapters: 31, aliases: ["Prov", "Pro", "Prv", "Pr"] },
  { id: 21, name: "Ecclesiastes", chapters: 12, aliases: ["Eccles", "Eccl", "Ecc", "Qoheleth"] },
  {
    id: 22,
    name: "Song of Solomon",
    chapters: 8,
    aliases: ["Song of Songs", "Song of Sol", "Songs of Solomon", "Song", "SoS", "Canticles", "Cant"],
  },
  { id: 23, name: "Isaiah", chapters: 66, aliases: ["Isa", "Is"] },
  { id: 24, name: "Jeremiah", chapters: 52, aliases: ["Jer", "Je", "Jr"] },
  { id: 25, name: "Lamentations", chapters: 5, aliases: ["Lam", "La"] },
  { id: 26, name: "Ezekiel", chapters: 48, aliases: ["Ezek", "Eze", "Ezk"] },
  { id: 27, name: "Daniel", chapters: 12, aliases: ["Dan", "Da", "Dn"] },
  { id: 28, name: "Hosea", chapters: 14, aliases: ["Hos", "Ho"] },
  { id: 29, name: "Joel", chapters: 3, aliases: ["Joe", "Jl"] },
  { id: 30, name: "Amos", chapters: 9, aliases: ["Amo"] },
  { id: 31, name: "Obadiah", chapters: 1, aliases: ["Obad", "Oba", "Ob"] },
  { id: 32, name: "Jonah", chapters: 4, aliases: ["Jon", "Jnh"] },
  { id: 33, name: "Micah", chapters: 7, aliases: ["Mic", "Mc"] },
  { id: 34, name: "Nahum", chapters: 3, aliases: ["Nah", "Na"] },
  { id: 35, name: "Habakkuk", chapters: 3, aliases: ["Hab"] },
  { id: 36, name: "Zephaniah", chapters: 3, aliases: ["Zeph", "Zep", "Zp"] },
  { id: 37, name: "Haggai", chapters: 2, aliases: ["Hag", "Hg"] },
  { id: 38, name: "Zechariah", chapters: 14, aliases: ["Zech", "Zec", "Zc"] },
  { id: 39, name: "Malachi", chapters: 4, aliases: ["Mal", "Ml"] },
  { id: 40, name: "Matthew", chapters: 28, aliases: ["Matt", "Mat", "Mt"] },
  { id: 41, name: "Mark", chapters: 16, aliases: ["Mrk", "Mk", "Mr"] },
  { id: 42, name: "Luke", chapters: 24, aliases: ["Luk", "Lk"] },
  { id: 43, name: "John", chapters: 21, aliases: ["Joh", "Jhn", "Jn"] },
  { id: 44, name: "Acts", chapters: 28, aliases: ["Act", "Ac", "Acts of the Apostles"] },
  { id: 45, name: "Romans", chapters: 16, aliases: ["Rom", "Ro", "Rm"] },
  { id: 46, name: "1 Corinthians", chapters: 16, aliases: numbered(1, ["Corinthians", "Cor", "Co"]) },
  { id: 47, name: "2 Corinthians", chapters: 13, aliases: numbered(2, ["Corinthians", "Cor", "Co"]) },
  { id: 48, name: "Galatians", chapters: 6, aliases: ["Gal", "Ga"] },
  { id: 49, name: "Ephesians", chapters: 6, aliases: ["Eph", "Ephes"] },
  { id: 50, name: "Philippians", chapters: 4, aliases: ["Phil", "Php", "Pp"] },
  { id: 51, name: "Colossians", chapters: 4, aliases: ["Col"] },
  { id: 52, name: "1 Thessalonians", chapters: 5, aliases: numbered(1, ["Thessalonians", "Thess", "Thes", "Th"]) },
  { id: 53, name: "2 Thessalonians", chapters: 3, aliases: numbered(2, ["Thessalonians", "Thess", "Thes", "Th"]) },
  { id: 54, name: "1 Timothy", chapters: 6, aliases: numbered(1, ["Timothy", "Tim", "Ti"]) },
  { id: 55, name: "2 Timothy", chapters: 4, aliases: numbered(2, ["Timothy", "Tim", "Ti"]) },
  { id: 56, name: "Titus", chapters: 3, aliases: ["Tit"] },
  { id: 57, name: "Philemon", chapters: 1, aliases: ["Philem", "Phm", "Pm"] },
  { id: 58, name: "Hebrews", chapters: 13, aliases: ["Heb"] },
  { id: 59, name: "James", chapters: 5, aliases: ["Jas", "Jm"] },
  { id: 60, name: "1 Peter", chapters: 5, aliases: numbered(1, ["Peter", "Pet", "Pe", "Pt"]) },
  { id: 61, name: "2 Peter", chapters: 3, aliases: numbered(2, ["Peter", "Pet", "Pe", "Pt"]) },
  { id: 62, name: "1 John", chapters: 5, aliases: numbered(1, ["John", "Jhn", "Jn", "Joh"]) },
  { id: 63, name: "2 John", chapters: 1, aliases: numbered(2, ["John", "Jhn", "Jn", "Joh"]) },
  { id: 64, name: "3 John", chapters: 1, aliases: numbered(3, ["John", "Jhn", "Jn", "Joh"]) },
  { id: 65, name: "Jude", chapters: 1, aliases: ["Jud", "Jd"] },
  { id: 66, name: "Revelation", chapters: 22, aliases: ["Rev", "Re", "Revelations", "Revelation of John", "The Revelation"] },
];

export function getBook(id: number): BibleBook | undefined {
  const b = BOOKS[id - 1];
  return b && b.id === id ? b : undefined;
}

/** Lowercase, drop dots and whitespace: "1 Cor." -> "1cor". */
export function normalizeAlias(s: string): string {
  return s.toLowerCase().replace(/[.\s]+/g, "");
}

const ALIAS_MAP: Map<string, number> = (() => {
  const m = new Map<string, number>();
  for (const b of BOOKS) {
    for (const a of [b.name, b.display, ...b.aliases]) {
      if (!a) continue;
      const key = normalizeAlias(a);
      if (!m.has(key)) m.set(key, b.id);
    }
  }
  return m;
})();

/** Look up a book id from any name/abbreviation ("Jn", "1 Cor.", "First Corinthians"). */
export function findBookId(name: string): number | undefined {
  return ALIAS_MAP.get(normalizeAlias(name));
}

/** All spellings (with spaces), longest first. For building regexes. */
export function allAliasSpellings(): { spelling: string; id: number }[] {
  const out: { spelling: string; id: number }[] = [];
  for (const b of BOOKS) {
    for (const a of new Set([b.name, ...(b.display ? [b.display] : []), ...b.aliases])) {
      out.push({ spelling: a, id: b.id });
    }
  }
  return out.sort((x, y) => y.spelling.length - x.spelling.length);
}
