// Server-side logic for /api/devo and /api/devo/archive, testable with an injected fetch.
// Reads public pages from devo.livingwordnra.com (never its /api/, which robots.txt disallows);
// the verse text itself comes from bolls.life (ESV) via the existing passage logic.
import { fetchPassage, Lru, type FetchLike } from "@/lib/bible/passage";
import type { Passage } from "@/lib/bible/types";
import { devotionalUrl, isValidSourceId, parseArchive, parseDevotional, SOURCE_ORIGIN, type ParsedDevotional } from "./parse";
import { splitPassageRef } from "./ref";
import type { ArchiveResponse, DevoResponse } from "./types";

export const USER_AGENT = "Inkbrain/0.1 (personal devotional reader)";
export const SOURCE_TIMEOUT_MS = 8000;

export const CACHE_TODAY = "public, s-maxage=3600, stale-while-revalidate=86400";
export const CACHE_PAST = "public, s-maxage=604800, stale-while-revalidate=86400";
export const CACHE_SHORT = "public, s-maxage=60, stale-while-revalidate=300";

const HOUR = 3600_000;
const WEEK = 7 * 24 * HOUR;

export type DevoFetch = (
  url: string,
  init?: { signal?: AbortSignal; headers?: Record<string, string>; redirect?: "manual" | "follow" },
) => Promise<{ ok: boolean; status: number; text(): Promise<string>; json(): Promise<unknown> }>;

export type DevoResult = { status: number; body: unknown; cacheControl: string | null };

type Entry<V> = { value: V; expires: number };

export type DevoCaches = {
  devos: Lru<Entry<ParsedDevotional>>;
  months: Lru<Entry<ArchiveResponse>>;
  passages: Lru<Entry<Passage>>;
};

export function createDevoCaches(): DevoCaches {
  return { devos: new Lru(200), months: new Lru(48), passages: new Lru(400) };
}

export interface DevoDeps {
  fetch: DevoFetch;
  now: () => Date;
  caches: DevoCaches;
}

class UpstreamError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const FRIENDLY_UPSTREAM = "The devotional site is not reachable right now. Try again in a little while.";

function getCached<V>(c: Lru<Entry<V>>, key: string, now: number): V | undefined {
  const hit = c.get(key);
  return hit && hit.expires > now ? hit.value : undefined;
}

async function getHtml(path: string, deps: DevoDeps): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), SOURCE_TIMEOUT_MS);
  try {
    const res = await deps.fetch(`${SOURCE_ORIGIN}${path}`, {
      signal: ctrl.signal,
      redirect: "manual",
      headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
    });
    // The site redirects unknown ids to another page: treat any redirect or 404 as "not found".
    if (res.status === 404 || (res.status >= 300 && res.status < 400)) throw new UpstreamError("Devotional not found", 404);
    if (!res.ok) throw new UpstreamError(FRIENDLY_UPSTREAM, 502);
    return await res.text();
  } catch (e) {
    if (e instanceof UpstreamError) throw e;
    throw new UpstreamError(FRIENDLY_UPSTREAM, 502);
  } finally {
    clearTimeout(timer);
  }
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && isoDate(d) === s;
}

export function isValidMonth(s: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

function isPast(date: string | null, deps: DevoDeps): boolean {
  return !!date && date < isoDate(deps.now());
}

async function loadParsed(path: string, deps: DevoDeps): Promise<ParsedDevotional> {
  const html = await getHtml(path, deps);
  const parsed = parseDevotional(html, `${SOURCE_ORIGIN}${path}`);
  if (!parsed.source_id || !parsed.title) throw new UpstreamError("Devotional not found", 404);
  if (parsed.questions.length === 0 && parsed.reading.length === 0) {
    throw new UpstreamError("The devotional page had an unexpected layout.", 502);
  }
  return parsed;
}

async function parsedById(id: string, deps: DevoDeps): Promise<ParsedDevotional> {
  const t = deps.now().getTime();
  const hit = getCached(deps.caches.devos, id, t);
  if (hit) return hit;
  const parsed = await loadParsed(`/d/${id}`, deps);
  deps.caches.devos.set(id, { value: parsed, expires: t + (isPast(parsed.date, deps) ? WEEK : HOUR) });
  return parsed;
}

async function monthList(month: string, deps: DevoDeps): Promise<ArchiveResponse> {
  const t = deps.now().getTime();
  const hit = getCached(deps.caches.months, month, t);
  if (hit) return hit;
  const html = await getHtml(`/archive?month=${month}`, deps);
  const entries = parseArchive(html, month)
    .filter((e) => e.date.startsWith(month))
    .map((e) => ({ ...e, id: e.url.slice(e.url.lastIndexOf("/") + 1) }));
  const value: ArchiveResponse = { month, entries };
  deps.caches.months.set(month, { value, expires: t + (month < isoDate(deps.now()).slice(0, 7) ? WEEK : HOUR) });
  return value;
}

/** ESV text for each chunk of the reference. Failures are reported, not thrown. */
async function esvFor(passageRef: string, deps: DevoDeps): Promise<{ passage: Passage[]; error: string | null }> {
  const refs = splitPassageRef(passageRef);
  if (refs.length === 0) return { passage: [], error: "Couldn't read the passage reference." };
  const t = deps.now().getTime();
  const results = await Promise.all(
    refs.map(async (ref) => {
      const key = `ESV:${ref.book}:${ref.chapter}:${ref.verse_from}-${ref.verse_to}`;
      const hit = getCached(deps.caches.passages, key, t);
      if (hit) return hit;
      try {
        const p = await fetchPassage(ref, "ESV", deps.fetch as unknown as FetchLike);
        deps.caches.passages.set(key, { value: p, expires: t + WEEK });
        return p;
      } catch {
        return null;
      }
    }),
  );
  const passage = results.filter((p): p is Passage => p !== null);
  const error = passage.length === results.length ? null : "The ESV text could not be loaded right now.";
  return { passage, error };
}

function fail(e: unknown): DevoResult {
  if (e instanceof UpstreamError) {
    return { status: e.status, body: { error: e.status === 404 ? "No devotional found for that request." : e.message }, cacheControl: null };
  }
  return { status: 502, body: { error: FRIENDLY_UPSTREAM }, cacheControl: null };
}

/** GET /api/devo?id=… | ?date=YYYY-MM-DD | (nothing: today / latest). */
export async function handleDevo(params: URLSearchParams, deps: DevoDeps): Promise<DevoResult> {
  const id = params.get("id");
  const date = params.get("date");
  try {
    let parsed: ParsedDevotional;
    if (id !== null) {
      if (!isValidSourceId(id)) return { status: 400, body: { error: "Invalid id" }, cacheControl: null };
      parsed = await parsedById(id, deps);
    } else if (date !== null) {
      if (!isValidDate(date)) return { status: 400, body: { error: "Invalid date (use YYYY-MM-DD)" }, cacheControl: null };
      const list = await monthList(date.slice(0, 7), deps);
      const entry = list.entries.find((e) => e.date === date);
      if (!entry) throw new UpstreamError("Devotional not found", 404);
      parsed = await parsedById(entry.id, deps);
    } else {
      const t = deps.now().getTime();
      const hit = getCached(deps.caches.devos, "latest", t);
      if (hit) {
        parsed = hit;
      } else {
        parsed = await loadParsed("/", deps);
        deps.caches.devos.set("latest", { value: parsed, expires: t + HOUR });
        deps.caches.devos.set(parsed.source_id, { value: parsed, expires: t + (isPast(parsed.date, deps) ? WEEK : HOUR) });
      }
    }

    const { passage, error } = await esvFor(parsed.passage_ref, deps);
    const body: DevoResponse = {
      source_id: parsed.source_id,
      source_url: parsed.source_url || devotionalUrl(parsed.source_id),
      title: parsed.title,
      date: parsed.date,
      passage_ref: parsed.passage_ref,
      passage,
      questions: parsed.questions,
      reading: parsed.reading,
      site_prayer: parsed.site_prayer,
      attribution: { name: "Living Word NRA", url: SOURCE_ORIGIN },
      passage_error: error,
    };
    const cacheControl = error ? CACHE_SHORT : id !== null || date !== null ? (isPast(parsed.date, deps) ? CACHE_PAST : CACHE_TODAY) : CACHE_TODAY;
    return { status: 200, body, cacheControl };
  } catch (e) {
    return fail(e);
  }
}

/** GET /api/devo/archive?month=YYYY-MM (default: the current month). */
export async function handleArchive(params: URLSearchParams, deps: DevoDeps): Promise<DevoResult> {
  const month = params.get("month") ?? isoDate(deps.now()).slice(0, 7);
  if (!isValidMonth(month)) return { status: 400, body: { error: "Invalid month (use YYYY-MM)" }, cacheControl: null };
  try {
    const list = await monthList(month, deps);
    const past = month < isoDate(deps.now()).slice(0, 7);
    return { status: 200, body: list, cacheControl: past ? CACHE_PAST : CACHE_TODAY };
  } catch (e) {
    return fail(e);
  }
}
