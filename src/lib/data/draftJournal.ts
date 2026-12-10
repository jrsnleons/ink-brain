// A synchronous safety net for debounced edits. IndexedDB and network writes are asynchronous and may not finish
// when the page is reloaded or killed; localStorage writes are synchronous. Every pending edit is stashed here the
// moment it is typed, removed once the real save succeeds, and replayed the next time the app loads.

const PREFIX = "inkbrain:draft:";

export type DraftKind = "title" | "block" | "app";

type Entry = { kind: DraftKind; id: string; value: unknown; at: number };

function ls(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

const keyOf = (kind: DraftKind, id: string) => `${PREFIX}${kind}:${id}`;

/** Remember an edit that is not saved yet. Never throws. */
export function stashDraft(kind: DraftKind, id: string, value: unknown): void {
  try {
    const entry: Entry = { kind, id, value, at: Date.now() };
    ls()?.setItem(keyOf(kind, id), JSON.stringify(entry));
  } catch {
    /* storage full or blocked: the normal debounce still saves */
  }
}

/** Forget a draft after its save succeeded. When `value` is given, only drop it if it is still that value. */
export function clearDraft(kind: DraftKind, id: string, value?: unknown): void {
  try {
    const s = ls();
    if (!s) return;
    if (value !== undefined) {
      const raw = s.getItem(keyOf(kind, id));
      if (raw && JSON.stringify((JSON.parse(raw) as Entry).value) !== JSON.stringify(value)) return;
    }
    s.removeItem(keyOf(kind, id));
  } catch {
    /* ignore */
  }
}

export function readDraft<T>(kind: DraftKind, id: string): T | undefined {
  try {
    const raw = ls()?.getItem(keyOf(kind, id));
    return raw ? ((JSON.parse(raw) as Entry).value as T) : undefined;
  } catch {
    return undefined;
  }
}

export function listDrafts(kind: DraftKind): Array<{ id: string; value: unknown }> {
  const out: Array<{ id: string; value: unknown }> = [];
  try {
    const s = ls();
    if (!s) return out;
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (!k?.startsWith(`${PREFIX}${kind}:`)) continue;
      const e = JSON.parse(s.getItem(k) ?? "null") as Entry | null;
      if (e && e.kind === kind) out.push({ id: e.id, value: e.value });
    }
  } catch {
    /* ignore */
  }
  return out;
}

export type DraftWriters = {
  title?(noteId: string, title: string): Promise<void>;
  block?(blockId: string, text: string): Promise<void>;
  app?(devotionalId: string, items: unknown): Promise<void>;
};

const MAX_AGE = 7 * 24 * 3600 * 1000;

function pruneOld(): void {
  try {
    const s = ls();
    if (!s) return;
    const dead: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (!k?.startsWith(PREFIX)) continue;
      const e = JSON.parse(s.getItem(k) ?? "null") as Entry | null;
      if (!e || Date.now() - e.at > MAX_AGE) dead.push(k);
    }
    for (const k of dead) s.removeItem(k);
  } catch {
    /* ignore */
  }
}

let inFlight: Promise<number> | null = null;

/**
 * Write every stashed draft through `writers`, dropping each one that succeeds. A draft whose write fails stays
 * for the next start and goes by itself after 7 days. Concurrent calls share one run. Returns how many were applied.
 */
export function replayDrafts(writers: DraftWriters): Promise<number> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    let applied = 0;
    for (const kind of ["title", "block", "app"] as const) {
      const write = writers[kind] as ((id: string, v: unknown) => Promise<void>) | undefined;
      if (!write) continue;
      for (const d of listDrafts(kind)) {
        try {
          await write(d.id, d.value);
          clearDraft(kind, d.id, d.value);
          applied++;
        } catch {
          /* keep it */
        }
      }
    }
    pruneOld();
    return applied;
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
}
