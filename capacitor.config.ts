import type { CapacitorConfig } from "@capacitor/cli";

// CAP_DEBUG=1 (set by the Android workflow for debug builds, or by hand before
// `npx cap sync android`) enables chrome://inspect WebView debugging. Release builds leave it off.
const debuggable = process.env.CAP_DEBUG === "1";

const config: CapacitorConfig = {
  appId: "app.inkbrain",
  appName: "Inkbrain",
  webDir: "out",
  backgroundColor: "#000000",
  android: {
    backgroundColor: "#000000",
    webContentsDebuggingEnabled: debuggable,
  },
  server: {
    androidScheme: "https",
    // Only needed for in-WebView navigations (e.g. auth redirects). Data calls
    // (fetch/XHR) are not restricted by this list; they go through NEXT_PUBLIC_API_BASE
    // and Supabase, with CORS allowing the https://localhost origin.
    allowNavigation: ["inkbrain-one.vercel.app", "*.supabase.co"],
  },
};

export default config;
