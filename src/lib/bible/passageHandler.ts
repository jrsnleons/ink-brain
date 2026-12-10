// Request handling for /api/bible/passage with everything injectable (fetch, cache, rate limiter, clock) so it can be tested.
// The upstream (bolls.life) is asked for whole chapters only and each chapter is cached, so any number of
// different verse ranges of one chapter cost one upstream request. Failures are cached briefly too.
import type { RateLimiter } from "@/lib/server/readPage";
import { fetchChapter, Lru, parsePassageParams, passageFromChapter, PassageError, type FetchLike } from "./passage";
import type { BibleTranslation } from "@/lib/data/types";
import type { Passage, PassageVerse } from "./types";

export type PassageCaches = {
  chapters: Lru<PassageVerse[]>;
  /** key -> expiry time (ms) and the error to replay. */
  failures: Map<string, { until: number; status: number; message: string }>;
};

export function createPassageCaches(): PassageCaches {
  return { chapters: new Lru<PassageVerse[]>(200), failures: new Map() };
}

export const FAILURE_TTL_MS = 30_000;

export type PassageDeps = {
  fetch: FetchLike;
  caches: PassageCaches;
  limiter: RateLimiter;
  now?: () => number;
};

export type PassageResult =
  | { status: 200; body: Passage; cacheControl: string }
  | { status: number; body: { error: string }; cacheControl?: string; retryAfter?: number };

export async function handlePassage(params: URLSearchParams, ip: string, deps: PassageDeps): Promise<PassageResult> {
  // Invalid requests are rejected before they cost a rate-limit slot or any upstream traffic.
  const parsed = parsePassageParams(params);
  if ("error" in parsed) return { status: 400, body: { error: parsed.error } };
  if (!deps.limiter.allow(ip)) return { status: 429, body: { error: "Too many requests. Please slow down." }, retryAfter: 60 };

  const { t, ref } = parsed;
  const now = deps.now ?? Date.now;
  const key = `${t}:${ref.book}:${ref.chapter}`;
  let chapter = deps.caches.chapters.get(key);
  if (!chapter) {
    const failed = deps.caches.failures.get(key);
    if (failed && failed.until > now()) return { status: failed.status, body: { error: failed.message } };
    try {
      chapter = await fetchChapter(ref, t as BibleTranslation, deps.fetch);
      deps.caches.chapters.set(key, chapter);
      deps.caches.failures.delete(key);
    } catch (e) {
      const status = e instanceof PassageError ? e.status : 502;
      const message = e instanceof PassageError ? e.message : "Bible text unavailable";
      deps.caches.failures.set(key, { until: now() + FAILURE_TTL_MS, status, message });
      if (deps.caches.failures.size > 500) {
        for (const [k, v] of deps.caches.failures) if (v.until <= now()) deps.caches.failures.delete(k);
      }
      return { status, body: { error: message } };
    }
  }
  try {
    return {
      status: 200,
      body: passageFromChapter(ref, t as BibleTranslation, chapter),
      cacheControl: "public, s-maxage=2592000, stale-while-revalidate=86400",
    };
  } catch (e) {
    const status = e instanceof PassageError ? e.status : 502;
    return { status, body: { error: e instanceof PassageError ? e.message : "Bible text unavailable" } };
  }
}
