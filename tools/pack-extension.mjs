// Packs extension/ into two store-ready zips from the same source files:
//   public/havruta-extension.zip          Chrome, Edge, Brave (load unpacked, Edge Add-ons)
//   public/havruta-extension-firefox.zip  Firefox (AMO), desktop and Android
// Localhost entries (used only for local development and tests) are removed from both.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const isDev = (p) => /^http:\/\/(localhost|127\.0\.0\.1)\//.test(p);

/** The manifest for one browser family, from the shared source manifest. */
export function manifestFor(src, target) {
  const mf = structuredClone(src);
  mf.host_permissions = (mf.host_permissions ?? []).filter((p) => !isDev(p));
  if (!mf.host_permissions.length) delete mf.host_permissions;
  for (const cs of mf.content_scripts ?? []) cs.matches = cs.matches.filter((m) => !isDev(m));
  if (target === "chromium") {
    // Chromium runs a service worker and warns about Firefox-only keys.
    mf.background = { service_worker: mf.background.service_worker, type: mf.background.type };
    delete mf.browser_specific_settings;
  } else {
    // Firefox runs background scripts (an event page) and does not know minimum_chrome_version.
    mf.background = { scripts: mf.background.scripts, type: mf.background.type };
    delete mf.minimum_chrome_version;
  }
  return mf;
}

function pack(target, out) {
  const dir = mkdtempSync(join(tmpdir(), `havruta-ext-${target}-`));
  cpSync(resolve("extension"), dir, { recursive: true });
  const mf = manifestFor(JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")), target);
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(mf, null, 2) + "\n");
  rmSync(out, { force: true });
  execFileSync("zip", ["-qr", out, ".", "-x", "*.DS_Store"], { cwd: dir });
  rmSync(dir, { recursive: true, force: true });
  console.log(`packed ${out} (v${mf.version}, ${target})`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  pack("chromium", resolve("public/havruta-extension.zip"));
  pack("firefox", resolve("public/havruta-extension-firefox.zip"));
}
