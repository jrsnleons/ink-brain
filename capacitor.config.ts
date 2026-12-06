import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.inkbrain",
  appName: "Inkbrain",
  webDir: "out",
  backgroundColor: "#000000",
  android: {
    backgroundColor: "#000000",
  },
  server: {
    androidScheme: "https",
  },
};

export default config;
