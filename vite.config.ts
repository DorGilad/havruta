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
      registerType: "prompt", // the app asks before switching to a new version (see src/pwa/update.ts)
      includeAssets: ["favicon.svg", "apple-touch-icon.png", "og-image.png"],
      manifest: {
        name: "חברותא · Havruta",
        short_name: "חברותא",
        description: "כל הקורס במקום אחד, ולומדים יחד: Moodle, תזכורות להגשות, פיד לכל קורס, חדרי לימוד ו-AI.",
        lang: "he",
        dir: "rtl",
        theme_color: "#1e3a5f",
        background_color: "#f8fafc",
        display: "standalone",
        start_url: ".",
        icons: [
          { src: "favicon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          { src: "icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,json}", "icon-*.png", "apple-touch-icon.png", "**/rubik-{hebrew,latin}-wght-normal-*.woff2"],
        // Never cache Moodle / AI / Graph calls in the SW: they carry tokens.
        // Heavy chunks that only some users need are not part of the first
        // download: they are cached the first time a page uses them.
        globIgnores: ["**/assets/{sdk,dist,Configuration,katex,AdminPage,pdf}-*.js", "**/assets/katex-*.css"],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.(m?js|css|woff2)$/.test(url.pathname),
            handler: "CacheFirst",
            options: { cacheName: "havruta-chunks", expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 60 } },
          },
        ],
        navigateFallback: "index.html",
        importScripts: ["sw-notify.js"],
      },
    }),
  ],
  test: { environment: "node" },
} as any);
