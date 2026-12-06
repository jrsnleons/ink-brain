// Clean verse text from bolls.life: it can carry HTML, Strong's numbers and footnotes.

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  ldquo: "“",
  rdquo: "”",
  lsquo: "‘",
  rsquo: "’",
  hellip: "…",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1].toLowerCase() === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return whole;
      try {
        return String.fromCodePoint(code);
      } catch {
        return whole;
      }
    }
    return NAMED[body.toLowerCase()] ?? whole;
  });
}

/** Strip Strong's tags with contents, other tags keeping text, decode entities, collapse whitespace. */
export function cleanVerseText(raw: string): string {
  let s = String(raw ?? "");
  s = s.replace(/<S\b[^>]*>[\s\S]*?<\/S>/gi, ""); // Strong's numbers: <S>1234</S>
  s = s.replace(/<(br|p|\/p)\b[^>]*>/gi, " ");
  s = s.replace(/<[^>]*>/g, "");
  s = decodeEntities(s);
  return s.replace(/[\s ]+/g, " ").trim();
}
