// Client side: loads a devotional (or the archive list) through our server route and keeps a
// copy in IndexedDB so a devotional that was opened once can be re-opened offline.
import { get, set } from "idb-keyval";
import type { ArchiveResponse, DevoResponse } from "./types";

const FRIENDLY = "Couldn't load the devotional. Check your connection and try again.";
const NOT_FOUND = "There is no devotional for that day.";

function isDevo(x: unknown): x is DevoResponse {
  const d = x as DevoResponse | null;
  return !!d && typeof d.source_id === "string" && typeof d.title === "string" && Array.isArray(d.questions) && Array.isArray(d.reading);
}

function isArchive(x: unknown): x is ArchiveResponse {
  const a = x as ArchiveResponse | null;
  return !!a && typeof a.month === "string" && Array.isArray(a.entries);
}

async function cacheGet(key: string): Promise<unknown> {
  try {
    return await get<unknown>(key);
  } catch {
    return undefined;
  }
}

async function cachePut(key: string, value: unknown): Promise<void> {
  try {
    await set(key, value);
  } catch {
    // Best effort.
  }
}

async function getJson(path: string): Promise<{ status: number; data: unknown } | null> {
  const base = process.env.NEXT_PUBLIC_API_BASE ?? "";
  try {
    const res = await fetch(`${base}${path}`);
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    return { status: res.status, data };
  } catch {
    return null;
  }
}

/**
 * Today's devotional (no args), one by source id, or one by date. Falls back to the cached copy
 * when offline. A copy whose ESV text failed to load is not kept as the cached copy.
 */
export async function fetchDevotional(opts: { id?: string; date?: string } = {}): Promise<DevoResponse> {
  const q = new URLSearchParams();
  if (opts.id) q.set("id", opts.id);
  else if (opts.date) q.set("date", opts.date);
  const qs = q.toString();
  const reqKey = `devo:req:${qs || "latest"}`;

  const res = await getJson(`/api/devo${qs ? `?${qs}` : ""}`);
  if (res && res.status === 404) throw new Error(NOT_FOUND);
  if (res && res.status === 200 && isDevo(res.data)) {
    if (!res.data.passage_error) {
      await cachePut(`devo:id:${res.data.source_id}`, res.data);
      await cachePut(reqKey, res.data);
    }
    return res.data;
  }
  // Offline or server trouble: use what we have.
  const hit = (await cacheGet(opts.id ? `devo:id:${opts.id}` : reqKey)) ?? (await cacheGet(reqKey));
  if (isDevo(hit)) return hit;
  const friendly = res && res.data && typeof (res.data as { error?: unknown }).error === "string" ? (res.data as { error: string }).error : FRIENDLY;
  throw new Error(friendly);
}

/** The devotionals of one month (YYYY-MM; default this month), for the day picker. */
export async function fetchArchive(month?: string): Promise<ArchiveResponse> {
  const qs = month ? `?month=${encodeURIComponent(month)}` : "";
  const key = `devo:archive:${month ?? "current"}`;
  const res = await getJson(`/api/devo/archive${qs}`);
  if (res && res.status === 200 && isArchive(res.data)) {
    await cachePut(key, res.data);
    return res.data;
  }
  const hit = await cacheGet(key);
  if (isArchive(hit)) return hit;
  throw new Error(FRIENDLY);
}
