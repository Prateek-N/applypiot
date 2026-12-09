import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";
import { ATS_HOST_PATTERNS } from "./lib/hosts";

/** Production dashboard URL, baked in at build time (popup has a dev toggle to override). */
const APP_URL = (process.env.WXT_APP_URL || "http://localhost:3000").replace(/\/$/, "");

function originPattern(url: string): string {
  const u = new URL(url);
  return `${u.protocol}//${u.hostname}/*`;
}

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  vite: () => ({
    plugins: [tailwindcss()],
    define: { __APP_URL__: JSON.stringify(APP_URL) },
  }),
  manifest: {
    name: "ApplyPilot",
    description: "Autofill job applications from your own profile.",
    version: "0.1.0",
    minimum_chrome_version: "116",
    // Section 11: storage, alarms, tabs, scripting, activeTab.
    permissions: ["storage", "alarms", "tabs", "scripting", "activeTab"],
    host_permissions: [...new Set([...ATS_HOST_PATTERNS, originPattern(APP_URL), "http://localhost/*"])],
    // Anything else is requested per site from the popup.
    optional_host_permissions: ["https://*/*", "http://*/*"],
    action: { default_title: "ApplyPilot" },
    icons: { 16: "icon/16.png", 32: "icon/32.png", 48: "icon/48.png", 128: "icon/128.png" },
  },
});
