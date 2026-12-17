/**
 * Anonymous debug log: what a user can send when Havruta misbehaves at their institution.
 * Collected: app version, browser, per-account connection state and counts, which sync parts failed, and recent
 * warnings. Never collected: tokens, keys, names, course titles, grades, post content.
 */
import { db, getKV } from "../db/db";
import { storagePersisted, isStandalone } from "../pwa/install";

const MAX = 150;
const ring: string[] = [];

/** Remove anything that could identify the user or unlock their accounts. Names are replaced separately. */
export function scrub(text: string): string {
  return text
    .replace(/\b(authorization|cookie|set-cookie|x-api-key|x-goog-api-key)\s*:\s*[^\n]*/gi, "$1: [removed]")
    .replace(/\bbearer\s+[^\s"',]+/gi, "Bearer [removed]")
    .replace(/\b(MoodleSession\w*)=([^;\s"']+)/g, "$1=[removed]")
    .replace(/\b(wstoken|authtoken|token|privatetoken|apikey|api_key|key|password|passport|sesskey|username|userid|user_id)=([^&\s"']+)/gi, "$1=[removed]")
    .replace(/("(?:token|privatetoken|apiKey|api_key|password|authtoken|wstoken|key|secret|nsec|sesskey|username|fullname|email|userid)"\s*:\s*)("[^"]*"|\d+)/gi, '$1"[removed]"')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}/g, "[api-key]")
    .replace(/\bAIza[0-9A-Za-z_-]{20,}/g, "[api-key]")
    .replace(/\bnsec1[0-9a-z]{20,}/g, "[nostr-key]")
    .replace(/[A-Za-z0-9+/_-]{40,}={0,2}/g, "[long-secret]")
    .replace(/\b[a-f0-9]{32,}\b/gi, "[hex-secret]")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]");
}

function remember(level: string, args: unknown[]) {
  const text = args.map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : typeof a === "string" ? a : (() => { try { return JSON.stringify(a); } catch { return String(a); } })())).join(" ");
  ring.push(`${new Date().toISOString().slice(11, 19)} ${level} ${scrub(text).slice(0, 400)}`);
  if (ring.length > MAX) ring.shift();
}

/** Keep the last warnings and errors in memory (never stored, never sent). */
export function captureConsole() {
  for (const level of ["warn", "error"] as const) {
    const orig = console[level].bind(console);
    console[level] = (...args: unknown[]) => { remember(level.toUpperCase(), args); orig(...args); };
  }
  window.addEventListener("error", (e) => remember("UNCAUGHT", [e.message]));
  window.addEventListener("unhandledrejection", (e) => remember("REJECTION", [e.reason]));
}

/** Results of the Moodle and network checks run in this session, already free of personal data. */
const checkReports: Record<string, string> = {};
export const rememberCheck = (name: string, report: string) => { checkReports[name] = report; };

export async function buildDebugReport(): Promise<string> {
  const [accounts, courses, groups, posts] = await Promise.all([db.accounts.toArray(), db.courses.toArray(), db.groups.count(), db.posts.count()]);
  const names = [
    ...accounts.map((a) => a.fullname), ...courses.flatMap((c) => [c.fullname, c.shortname]),
    await getKV<string>("settings.displayName", ""),
  ].filter((n) => n && n.length > 1).sort((a, b) => b.length - a.length);
  const anonymise = (s: string) => names.reduce((acc, n) => acc.split(n).join("[name]"), scrub(s));
  const hours = (t?: number) => (t ? `${Math.round((Date.now() - t) / 3600_000)}h ago` : "never");
  const lines = [
    "Havruta · anonymous debug log",
    `app: ${__APP_VERSION__}`,
    `browser: ${navigator.userAgent.replace(/\(.*?\)/g, "").trim().slice(0, 140)}`,
    `platform: ${/iphone|ipad/i.test(navigator.userAgent) ? "iOS" : /android/i.test(navigator.userAgent) ? "Android" : "desktop"} · installed: ${isStandalone()} · storage persisted: ${await storagePersisted()} · online: ${navigator.onLine}`,
    `language: ${document.documentElement.lang}`,
    "",
    `accounts: ${accounts.length}`,
    ...accounts.map((a, i) => {
      const mine = courses.filter((c) => c.accountId === a.id);
      return `  #${i + 1} ${a.institutionId} @ ${new URL(a.siteUrl).host} · status ${a.status ?? "ok"} · last full sync ${hours(a.lastSyncOk)} · failed parts: ${a.partial?.join(",") || "none"} · courses ${mine.length} (staff ${mine.filter((c) => c.role === "staff").length}, unknown ${mine.filter((c) => !c.role || c.role === "unknown").length})`;
    }),
    "",
    `features: cloud ${(await getKV<string | null>("cloud.active", null)) ?? "none"} · reminders ${(await getKV<boolean>("reminders.enabled", false)) ? "on" : "off"} · groups ${groups} · posts ${posts}`,
    "",
    ...Object.entries(checkReports).flatMap(([k, v]) => [`--- ${k} ---`, anonymise(v), ""]),
    `--- recent warnings (${ring.length}) ---`,
    ...ring.map(anonymise),
  ];
  return lines.join("\n");
}
