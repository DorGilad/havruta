// Checks public/ads/manifest.json with the same rules the app and the admin panel use.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
try {
  const { validateManifest } = await server.ssrLoadModule("/src/ads/validate.ts");
  const m = JSON.parse(readFileSync(resolve("public/ads/manifest.json"), "utf8"));
  const r = validateManifest(m);
  if (!r.ok) { console.error("ads manifest errors:", JSON.stringify(r.errors)); process.exitCode = 1; }
  else console.log(`ads manifest OK (${m.campaigns.length} campaigns)`);
} finally { await server.close(); }
