// The function the UI uses to read a page. Production always uses readPage.
// In development a test can replace it by setting window.__inkbrainReader before the page loads
// (used by the Playwright run, where there is no API key). The branch sits behind a
// NODE_ENV check that the bundler removes from production builds.
import { readPage } from "@/lib/ai/client";
import type { ReadPageRequest, ReadPageResponse } from "@/lib/ai/types";

export type Reader = (req: ReadPageRequest) => Promise<ReadPageResponse>;

export function getReader(): Reader {
  if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
    const override = (window as unknown as { __inkbrainReader?: Reader }).__inkbrainReader;
    if (typeof override === "function") return override;
  }
  return readPage;
}
