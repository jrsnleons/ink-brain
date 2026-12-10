// Retry a failing save a few times with exponential backoff. Used by the editors' autosave so a brief outage
// (offline, Supabase hiccup) does not lose an edit; the saved indicator shows "Couldn't save — retrying".

export type RetryOptions = {
  /** Total tries, including the first. */
  attempts?: number;
  baseMs?: number;
  maxMs?: number;
  /** Called after a failed try that will be followed by another (1-based number of the try that failed). */
  onRetry?(failedAttempt: number, error: unknown): void;
  /** Injected for tests. */
  sleep?(ms: number): Promise<void>;
};

export const backoffDelay = (failedAttempt: number, baseMs = 800, maxMs = 8000): number =>
  Math.min(maxMs, baseMs * 2 ** (failedAttempt - 1));

/** Run `fn`; on failure wait 0.8 s, 1.6 s, 3.2 s ... and try again. Rejects with the last error. */
export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const attempts = Math.max(1, opts.attempts ?? 4);
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let last: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      if (i === attempts) break;
      opts.onRetry?.(i, err);
      await sleep(backoffDelay(i, opts.baseMs, opts.maxMs));
    }
  }
  throw last;
}
