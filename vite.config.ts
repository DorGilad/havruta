import { defineConfig } from "vite";
import { execSync } from "node:child_process";

// Shown in Settings and in the Moodle check report, so we know which build a user runs.
const sha = process.env.GITHUB_SHA?.slice(0, 7) ?? (() => { try { return execSync("git rev-parse --short HEAD").toString().trim(); } catch { return "dev"; } })();
const APP_VERSION = `${sha} · ${new Date().toISOString().slice(0, 10)}`;
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  base: "./",
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg"],
      manifest: {
        name: "Havruta",
        short_name: "Havruta",
        description: "Course-centric social learning, local-first",
        theme_color: "#1e3a5f",
        background_color: "#f8fafc",
        display: "standalone",
        start_url: ".",
        icons: [{ src: "favicon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,json}"],
        // Never cache Moodle / AI / Graph calls in the SW: they carry tokens.
        navigateFallback: "index.html",
        importScripts: ["sw-notify.js"],
      },
    }),
  ],
  test: { environment: "node" },
} as any);
