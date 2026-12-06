import type { NextConfig } from "next";

// Two builds from one codebase:
// - `CAPACITOR=1` (npm run build:app): static export to `out/` for the APK.
//   No dynamic route segments (use query params, e.g. `/note/?id=...`).
//   API route files are named `route.server.ts`, and that extension is left out
//   of `pageExtensions` here, so the export build ignores them.
// - Normal build (Vercel / web): a regular Next build, so the route handlers in
//   `src/app/api/**/route.server.ts` (AI, anything with secrets) work.
//   The APK calls that deployment via NEXT_PUBLIC_API_BASE.
const isCapacitor = process.env.CAPACITOR === "1";

const nextConfig: NextConfig = {
  ...(isCapacitor ? { output: "export" as const } : {}),
  pageExtensions: isCapacitor ? ["tsx", "ts", "jsx", "js"] : ["server.ts", "tsx", "ts", "jsx", "js"],
  images: { unoptimized: true },
  trailingSlash: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
