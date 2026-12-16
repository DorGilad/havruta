// Packs extension/ into public/havruta-extension.zip for users and the Chrome Web Store,
// without the localhost entries used only for local development and tests.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const src = resolve("extension");
const out = resolve("public/havruta-extension.zip");
const dir = mkdtempSync(join(tmpdir(), "havruta-ext-"));
cpSync(src, dir, { recursive: true });

const isDev = (p) => /^http:\/\/(localhost|127\.0\.0\.1)\//.test(p);
const mf = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
mf.host_permissions = (mf.host_permissions ?? []).filter((p) => !isDev(p));
if (!mf.host_permissions.length) delete mf.host_permissions;
for (const cs of mf.content_scripts ?? []) cs.matches = cs.matches.filter((m) => !isDev(m));
writeFileSync(join(dir, "manifest.json"), JSON.stringify(mf, null, 2) + "\n");

rmSync(out, { force: true });
execFileSync("zip", ["-qr", out, ".", "-x", "*.DS_Store"], { cwd: dir });
rmSync(dir, { recursive: true, force: true });
console.log(`packed ${out} (v${mf.version})`);
