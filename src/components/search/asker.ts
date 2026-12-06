// The function the Ask panel uses. Production always uses askNotes. In development a test can set
// window.__inkbrainAsk before the page loads (there is no sign-in or API key in the Playwright run);
// the branch sits behind a NODE_ENV check that the bundler removes from production builds.
import { askNotes } from "@/lib/ai/client";
import type { AskRequest, AskResponse } from "@/lib/ai/types";

export type Asker = (req: AskRequest) => Promise<AskResponse>;

export function getAsker(): Asker {
  if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
    const override = (window as unknown as { __inkbrainAsk?: Asker }).__inkbrainAsk;
    if (typeof override === "function") return override;
  }
  return askNotes;
}
