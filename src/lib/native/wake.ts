// Keep the screen awake while a note editor is open, using the standard Screen Wake Lock
// API (no plugin, no Google dependency). Best effort: WebView builds without support
// simply skip it. Call from an editor effect: `useEffect(() => keepAwake(), [])`.

type WakeLockSentinelLike = { release(): Promise<void> };
type WakeLockNav = { wakeLock?: { request(type: "screen"): Promise<WakeLockSentinelLike> } };

/** Requests a screen wake lock and re-acquires it when the page becomes visible. Returns a release function. */
export function keepAwake(): () => void {
  if (typeof navigator === "undefined" || typeof document === "undefined") return () => {};
  const wl = (navigator as unknown as WakeLockNav).wakeLock;
  if (!wl) return () => {};
  let sentinel: WakeLockSentinelLike | null = null;
  let stopped = false;
  const acquire = async () => {
    try {
      const s = await wl.request("screen");
      if (stopped) void s.release();
      else sentinel = s;
    } catch {
      // Denied (battery saver, not visible): ignore.
    }
  };
  const onVisible = () => {
    if (document.visibilityState === "visible" && !sentinel) void acquire();
  };
  document.addEventListener("visibilitychange", onVisible);
  void acquire();
  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", onVisible);
    void sentinel?.release().catch(() => {});
    sentinel = null;
  };
}
