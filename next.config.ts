import type { NextConfig } from "next";

// Static export for Capacitor (the APK serves the files in `out/`).
// - No dynamic route segments (no `[id]` folders): use query params for
//   client routing, e.g. `/note/?id=...`.
// - Server routes (AI, anything with secrets) will live on a separate
//   deployment later, not in this app.
const nextConfig: NextConfig = {
  output: "export",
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
