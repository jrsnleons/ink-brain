// Hardware / gesture back button on Android (Capacitor).
//
// Contract with the UI (adopt whenever a sheet, dialog or menu opens):
//   window.addEventListener("inkbrain:back", (e) => {
//     if (!isOpen) return;          // not ours, ignore
//     e.preventDefault();           // claim the back press
//     close();
//   });
// The event is a cancelable CustomEvent. If any listener calls preventDefault()
// the native handler does nothing more. Otherwise: go back in history, and on the
// home route minimise the app instead of closing it.

export const BACK_EVENT = "inkbrain:back";

/** Pure decision, kept separate so it is unit-testable. */
export function backAction(opts: { handled: boolean; pathname: string; canGoBack: boolean }): "none" | "history" | "minimize" {
  if (opts.handled) return "none";
  const home = opts.pathname === "/" || opts.pathname === "/index.html";
  if (!home && opts.canGoBack) return "history";
  return "minimize";
}

/** Returns true when a UI listener claimed the back press. */
export function dispatchBack(): boolean {
  const ev = new CustomEvent(BACK_EVENT, { cancelable: true });
  window.dispatchEvent(ev);
  return ev.defaultPrevented;
}

/** Registers the Capacitor back handler. No-op on the web. Returns a cleanup function. */
export async function registerBackButton(): Promise<() => void> {
  const { Capacitor } = await import("@capacitor/core");
  if (!Capacitor.isNativePlatform()) return () => {};
  const { App } = await import("@capacitor/app");
  const handle = await App.addListener("backButton", ({ canGoBack }) => {
    const action = backAction({ handled: dispatchBack(), pathname: window.location.pathname, canGoBack });
    if (action === "history") window.history.back();
    else if (action === "minimize") void App.minimizeApp();
  });
  return () => void handle.remove();
}
