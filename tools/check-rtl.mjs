// Fails when a component uses left/right-only spacing or alignment classes, which break in Hebrew (RTL).
// Use the logical ones instead: ms-/me-/ps-/pe-, start-/end-, text-start/text-end, rounded-s/e, border-s/e.
// A line that really needs a physical side (e.g. LTR-only content) can end with: // rtl-ok
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const RE = /(?<![\w-])(?:-?(?:ml|mr|pl|pr|left|right)-(?:\d|px|auto|full|\[)|text-(?:left|right)\b|rounded-(?:l|r|tl|tr|bl|br)(?:-|\b)|border-(?:l|r)(?:-|\b)|scroll-(?:ml|mr|pl|pr)-)/;
const files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx$/.test(f)) files.push(p); } })("src");
const hits = [];
for (const f of files) readFileSync(f, "utf8").split("\n").forEach((line, i) => { if (RE.test(line) && !line.includes("rtl-ok")) hits.push(`${f}:${i + 1}: ${line.trim().slice(0, 120)}`); });
if (hits.length) { console.error(`rtl: ${hits.length} physical direction class(es):\n${hits.join("\n")}`); process.exit(1); }
console.log(`rtl: ${files.length} files, 0 physical direction classes`);
