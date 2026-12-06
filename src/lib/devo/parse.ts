// Pure parsing of devo.livingwordnra.com pages (a Next.js site). No DOM, no dependencies:
// small tag-aware string scanning that tolerates attribute order, whitespace and entities.

export const SOURCE_ORIGIN = "https://devo.livingwordnra.com";

export type ParsedDevotional = {
  source_id: string;
  source_url: string;
  title: string;
  /** YYYY-MM-DD, or null when the page gives no date. */
  date: string | null;
  passage_ref: string;
  questions: string[];
  /** Reading paragraphs, plain text. */
  reading: string[];
  site_prayer: string | null;
};

export type ArchiveEntry = { date: string; title: string; url: string };

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  middot: "·",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return m;
      try {
        return String.fromCodePoint(code);
      } catch {
        return m;
      }
    }
    return NAMED[body.toLowerCase()] ?? m;
  });
}

/** Tags to plain text. <br> becomes a newline; entities are decoded; whitespace is collapsed. */
export function htmlToText(html: string): string {
  const t = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|svg)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return decodeEntities(t)
    .replace(/[ \t\r\f\v ]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .trim();
}

/** Attribute value from a tag's attribute string, or null. */
function attr(tagAttrs: string, name: string): string | null {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(tagAttrs);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : null;
}

/** Inner HTML of the first <section> whose aria-labelledby is `s-<name>` (or whose id is). */
function sectionInner(html: string, name: string): string | null {
  const re = /<section\b([^>]*)>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const a = m[1];
    if (attr(a, "aria-labelledby") === `s-${name}` || attr(a, "id") === `s-${name}`) {
      const start = m.index + m[0].length;
      const end = html.toLowerCase().indexOf("</section", start);
      return html.slice(start, end < 0 ? undefined : end);
    }
  }
  return null;
}

/** Inner HTML of every <tag ...> ... </tag> in `html` (non-nested tags such as p, li). */
function elements(html: string, tag: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}\\s*>`, "gi");
  for (const m of html.matchAll(re)) out.push(m[1]);
  return out;
}

/** Drop the visible numbering span ("1.") the site puts inside list items. */
function stripNumbering(inner: string): string {
  return inner.replace(/<span\b[^>]*(?:class\s*=\s*["'][^"']*\br-num\b[^"']*["']|aria-hidden\s*=\s*["']true["'])[^>]*>[\s\S]*?<\/span\s*>/gi, "");
}

type JsonLd = { headline?: string; datePublished?: string; id?: string; keywords?: string };

/** The BlogPosting JSON-LD block, if any. */
function readJsonLd(html: string): JsonLd {
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  for (const m of html.matchAll(re)) {
    if (!/ld\+json/i.test(m[1])) continue;
    let data: unknown;
    try {
      data = JSON.parse(m[2]);
    } catch {
      continue;
    }
    const nodes: unknown[] = Array.isArray(data) ? data : [data];
    for (const n of nodes) {
      if (!n || typeof n !== "object") continue;
      const o = n as Record<string, unknown>;
      const graph = Array.isArray(o["@graph"]) ? (o["@graph"] as unknown[]) : [o];
      for (const g of graph) {
        if (!g || typeof g !== "object") continue;
        const x = g as Record<string, unknown>;
        const type = String(x["@type"] ?? "");
        if (!/Article|BlogPosting/i.test(type)) continue;
        const main = x.mainEntityOfPage;
        const id = main && typeof main === "object" ? (main as Record<string, unknown>)["@id"] : undefined;
        return {
          headline: typeof x.headline === "string" ? x.headline : undefined,
          datePublished: typeof x.datePublished === "string" ? x.datePublished : undefined,
          id: typeof id === "string" ? id : undefined,
          keywords: typeof x.keywords === "string" ? x.keywords : undefined,
        };
      }
    }
  }
  return {};
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** "Sunday, December 6, 2026" -> "2026-12-06". */
export function parseLongDate(text: string): string | null {
  const m = /([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/.exec(text);
  if (!m) return null;
  const mi = MONTHS.indexOf(m[1].toLowerCase());
  if (mi < 0) return null;
  return `${m[3]}-${pad(mi + 1)}-${pad(Number(m[2]))}`;
}

const ID_RE = /\/d\/([A-Za-z0-9_-]+)/;

export function devotionalUrl(id: string): string {
  return `${SOURCE_ORIGIN}/d/${id}`;
}

export function isValidSourceId(id: string): boolean {
  return /^[A-Za-z0-9_-]{1,80}$/.test(id);
}

export function parseDevotional(html: string, url: string): ParsedDevotional {
  const ld = readJsonLd(html);

  const h1 = /<h1\b([^>]*)>([\s\S]*?)<\/h1\s*>/gi;
  let title = "";
  for (const m of html.matchAll(h1)) {
    if (attr(m[1], "id") === "dev-title") {
      title = htmlToText(m[2]);
      break;
    }
  }
  if (!title && ld.headline) title = decodeEntities(ld.headline).trim();

  let passage_ref = "";
  for (const m of html.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p\s*>/gi)) {
    const cls = attr(m[1], "class") ?? "";
    if (/\br-meta\b/.test(cls)) {
      const first = elements(m[2], "span")[0];
      if (first !== undefined) passage_ref = htmlToText(first);
      break;
    }
  }
  if (!passage_ref && ld.keywords) {
    const parts = ld.keywords.split(",").map((s) => s.trim());
    passage_ref = parts.find((p) => /\d/.test(p)) ?? "";
  }

  const questions = elements(sectionInner(html, "questions") ?? "", "li")
    .map((li) => htmlToText(stripNumbering(li)))
    .filter(Boolean);
  const reading = elements(sectionInner(html, "word") ?? "", "p")
    .map(htmlToText)
    .filter(Boolean);
  const prayerParas = elements(sectionInner(html, "prayer") ?? "", "p")
    .map(htmlToText)
    .filter(Boolean);

  let date: string | null = null;
  if (ld.datePublished) {
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(ld.datePublished);
    if (m) date = m[1];
  }
  if (!date) {
    const label = /aria-label\s*=\s*"([^"]*Open the calendar[^"]*)"/i.exec(html);
    if (label) date = parseLongDate(decodeEntities(label[1]));
  }

  const idFrom = (s: string | undefined) => (s ? ID_RE.exec(s)?.[1] : undefined);
  const source_id = idFrom(ld.id) ?? idFrom(url) ?? "";

  return {
    source_id,
    source_url: source_id ? devotionalUrl(source_id) : url,
    title,
    date,
    passage_ref,
    questions,
    reading,
    site_prayer: prayerParas.length ? prayerParas.join("\n\n") : null,
  };
}

/**
 * Archive calendar page (/archive?month=YYYY-MM): "December 2026" heading, then one link per day
 * whose first span is the day number and last span the title. `monthHint` (YYYY-MM) is used when
 * the heading cannot be read.
 */
export function parseArchive(html: string, monthHint?: string): ArchiveEntry[] {
  let ym = monthHint && /^\d{4}-\d{2}$/.test(monthHint) ? monthHint : "";
  const heading = /<h2\b[^>]*\bid\s*=\s*["']month-h["'][^>]*>([\s\S]*?)<\/h2\s*>/i.exec(html);
  if (heading) {
    const m = /([A-Za-z]+)\s+(\d{4})/.exec(htmlToText(heading[1]));
    const mi = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
    if (m && mi >= 0) ym = `${m[2]}-${pad(mi + 1)}`;
  }
  if (!ym) return [];

  const out: ArchiveEntry[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const href = attr(m[1], "href") ?? "";
    const id = ID_RE.exec(href)?.[1];
    if (!id || seen.has(id)) continue;
    const spans = elements(m[2], "span")
      .map(htmlToText)
      .filter(Boolean);
    const day = spans.length ? /^\d{1,2}$/.exec(spans[0].trim())?.[0] : undefined;
    if (!day || spans.length < 2) continue;
    seen.add(id);
    out.push({ date: `${ym}-${pad(Number(day))}`, title: spans[spans.length - 1], url: devotionalUrl(id) });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
