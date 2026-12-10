// Pure wikilink helpers: parse [[Title]], [[Title|alias]], [[Title#Heading]], [[Title#^block]] in paragraph text,
// and rewrite them (rename, unlink, link a plain mention). No browser or store access.

export type WikiLink = {
  /** Index of the first "[" and one past the last "]". */
  start: number;
  end: number;
  /** The text exactly as written, brackets included. */
  raw: string;
  /** Everything before "|", trimmed and unescaped ("Note#Heading"). */
  full: string;
  /** The part of `full` before the first "#": the note title. */
  target: string;
  /** From the first "#" on ("#Heading" or "#^id"), or "". Kept when a link is rewritten. */
  suffix: string;
  heading: string | null;
  /** The block id of "[[Note#^id]]". Not resolved yet; treated like a plain link to the note. */
  blockRef: string | null;
  alias: string | null;
  /** What to show: the alias, else the target text. */
  display: string;
};

export type Segment = { type: "text"; text: string } | { type: "link"; link: WikiLink };

const unescape = (s: string) => s.replace(/\\([[\]|\\])/g, "$1");

/**
 * Lowercase, NFC, trimmed, single-spaced: how titles are compared. Brackets, pipes and line breaks count as spaces
 * (a link cannot contain them), so a note titled "A|B [x]" still matches the link [[A B x]].
 */
export function normTitle(s: string): string {
  return s.normalize("NFC").replace(/[[\]|\n\r]+/g, " ").trim().replace(/\s+/g, " ").toLowerCase();
}

/** A title as it is written inside brackets: no brackets, pipes or line breaks. */
export function sanitizeTitle(title: string): string {
  return title.replace(/[[\]|\n\r]+/g, " ").replace(/\s+/g, " ").trim();
}

function parseInner(inner: string): Omit<WikiLink, "start" | "end" | "raw"> | null {
  // Split at the first "|" that is not escaped.
  let cut = -1;
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === "\\") i++;
    else if (inner[i] === "|") {
      cut = i;
      break;
    }
  }
  const left = cut < 0 ? inner : inner.slice(0, cut);
  const aliasRaw = cut < 0 ? null : inner.slice(cut + 1);
  const full = unescape(left).trim();
  const hash = full.indexOf("#");
  const target = (hash < 0 ? full : full.slice(0, hash)).trim();
  if (!target) return null;
  const suffix = hash < 0 ? "" : full.slice(hash);
  const tail = suffix.slice(1);
  const blockRef = tail.startsWith("^") && tail.length > 1 ? tail.slice(1) : null;
  const heading = suffix && !blockRef && tail.trim() ? tail.trim() : null;
  const alias = aliasRaw === null ? null : unescape(aliasRaw).trim() || null;
  return { full, target, suffix, heading, blockRef, alias, display: alias ?? full.replace(/#\^?$/, "") };
}

/** Every [[...]] in the text, in order. A "\" before "[[" escapes it; nested "[[" restarts at the inner one. */
export function parseWikilinks(text: string): WikiLink[] {
  const out: WikiLink[] = [];
  const n = text.length;
  let i = 0;
  while (i < n) {
    const c = text[i];
    if (c === "\\") {
      i += 2;
      continue;
    }
    if (c !== "[" || text[i + 1] !== "[") {
      i++;
      continue;
    }
    // "[[[a]]]": the link is the last two brackets.
    while (text[i + 2] === "[") i++;
    let j = i + 2;
    let close = -1;
    let restart = -1;
    while (j < n) {
      const d = text[j];
      if (d === "\n") break;
      if (d === "\\") {
        j += 2;
        continue;
      }
      if (d === "[" && text[j + 1] === "[") {
        restart = j;
        break;
      }
      if (d === "]" && text[j + 1] === "]") {
        close = j;
        break;
      }
      j++;
    }
    if (restart >= 0) {
      i = restart;
      continue;
    }
    if (close < 0) {
      i += 2;
      continue;
    }
    const parsed = parseInner(text.slice(i + 2, close));
    if (parsed) out.push({ ...parsed, start: i, end: close + 2, raw: text.slice(i, close + 2) });
    i = close + 2;
  }
  return out;
}

export const hasWikilinks = (text: string): boolean => text.includes("[[") && parseWikilinks(text).length > 0;

/** Split text into plain runs and links, for rendering. */
export function segmentText(text: string): Segment[] {
  const out: Segment[] = [];
  let at = 0;
  for (const link of parseWikilinks(text)) {
    if (link.start > at) out.push({ type: "text", text: text.slice(at, link.start) });
    out.push({ type: "link", link });
    at = link.end;
  }
  if (at < text.length) out.push({ type: "text", text: text.slice(at) });
  return out;
}

/** Distinct note titles a text links to (the part before "#"), in order of first use. Comparison is case-insensitive. */
export function linkTargets(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of parseWikilinks(text)) {
    const key = normTitle(l.target);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(l.target);
  }
  return out;
}

/** Titles to try, in order, when resolving a link: the whole target first ("C# notes"), then the part before "#". */
export function candidatesOf(link: Pick<WikiLink, "full" | "target">): string[] {
  return link.full === link.target ? [link.target] : [link.full, link.target];
}

/** "[[Title]]" or "[[Title|alias]]". */
export function formatWikilink(title: string, alias?: string | null): string {
  const t = sanitizeTitle(title) || "Untitled";
  const a = alias ? sanitizeTitle(alias) : "";
  return a && a !== t ? `[[${t}|${a}]]` : `[[${t}]]`;
}

const matches = (l: WikiLink, title: string): boolean => {
  const want = normTitle(title);
  return normTitle(l.target) === want || normTitle(l.full) === want;
};

const splice = (text: string, edits: Array<{ start: number; end: number; with: string }>): string => {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.with + out.slice(e.end);
  return out;
};

/** Whether the text already links to this title. */
export const linksTo = (text: string, title: string): boolean => parseWikilinks(text).some((l) => matches(l, title));

/** [[Old]] -> [[New]] everywhere, keeping the alias and any #heading. */
export function rewriteLinkTitle(text: string, oldTitle: string, newTitle: string): string {
  const next = sanitizeTitle(newTitle);
  if (!next) return text;
  const edits: Array<{ start: number; end: number; with: string }> = [];
  for (const l of parseWikilinks(text)) {
    if (!matches(l, oldTitle)) continue;
    const wholeMatch = normTitle(l.full) === normTitle(oldTitle) && normTitle(l.target) !== normTitle(oldTitle);
    const suffix = wholeMatch ? "" : l.suffix;
    const alias = l.alias ? `|${l.alias.replace(/[|\]]/g, " ")}` : "";
    edits.push({ start: l.start, end: l.end, with: `[[${next}${suffix}${alias}]]` });
  }
  return edits.length ? splice(text, edits) : text;
}

/** [[Title]] -> Title and [[Title|alias]] -> alias, for every link to that title. */
export function unlinkTitle(text: string, title: string): string {
  const edits = parseWikilinks(text)
    .filter((l) => matches(l, title))
    .map((l) => ({ start: l.start, end: l.end, with: l.alias ?? l.target }));
  return edits.length ? splice(text, edits) : text;
}

/** Add " [[Title]]" at the end unless the text already links to that title. */
export function appendWikilink(text: string, title: string): string {
  if (linksTo(text, title)) return text;
  const link = formatWikilink(title);
  const base = text.replace(/\s+$/, "");
  return base ? `${base} ${link}` : link;
}

export type Mention = { start: number; end: number; matched: string };

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** Plain occurrences of a title (case-insensitive, whole words, outside existing links). */
export function findMentions(text: string, title: string): Mention[] {
  const t = sanitizeTitle(title);
  if (t.length < 2) return [];
  const re = new RegExp(`(?<![\\p{L}\\p{N}_])${t.split(/\s+/).map(escapeRe).join("\\s+")}(?![\\p{L}\\p{N}_])`, "giu");
  const links = parseWikilinks(text);
  const out: Mention[] = [];
  for (const m of text.matchAll(re)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (links.some((l) => start < l.end && end > l.start)) continue;
    out.push({ start, end, matched: m[0] });
  }
  return out;
}

/** Turn one plain mention into a link: "see sermon notes" -> "see [[Sermon notes|sermon notes]]". */
export function linkMention(text: string, mention: Mention, title: string): string {
  const same = mention.matched === sanitizeTitle(title);
  const link = formatWikilink(title, same ? null : mention.matched);
  return text.slice(0, mention.start) + link + text.slice(mention.end);
}

/** Link the first plain mention of the title; with none, append the link. A text that already links to it is returned as is. */
export function ensureWikilink(text: string, title: string): string {
  if (linksTo(text, title)) return text;
  const first = findMentions(text, title)[0];
  return first ? linkMention(text, first, title) : appendWikilink(text, title);
}

/**
 * The handwriting reader may write the brackets into its transcription. Turn them into plain text
 * and report the titles as suggestions: a link is never created without the user accepting it.
 */
export function splitReadLinks(text: string, links: string[] = []): { text: string; links: string[] } {
  const found = parseWikilinks(text);
  const plain = found.length ? splice(text, found.map((l) => ({ start: l.start, end: l.end, with: l.display }))) : text;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [...links, ...found.map((l) => l.target)]) {
    const t = sanitizeTitle(raw.replace(/^\s*\[\[|\]\]\s*$/g, "")).slice(0, 120);
    const key = normTitle(t);
    if (!t || seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length === 5) break;
  }
  return { text: plain, links: out };
}
