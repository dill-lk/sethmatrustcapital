import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "lk.sethmatrustcapital.app",
  appName: "Sethma Trust Capital",
  webDir: "dist",
  server: {
    url: "https://sethmatrustcapital.lovable.app",
    cleartext: false,
  },
};

export default config;
