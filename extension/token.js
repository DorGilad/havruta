/** Pure helpers for Moodle mobile launch tokens (no browser APIs, so they can be unit-tested). */
import { md5 } from "./md5.js";

// Sites may force their own scheme (tool_mobile | forcedurlscheme), so any scheme is accepted.
const TOKEN_URL = /^([a-z][a-z0-9+.-]*):\/\/token=([^#?&\s]+)/i;

/** Moodle signs with md5($CFG->wwwroot . passport). wwwroot can differ from what the user typed. */
export function siteVariants(siteUrl) {
  const u = new URL(siteUrl);
  const host = u.host.toLowerCase();
  const hosts = [host, host.startsWith("www.") ? host.slice(4) : `www.${host}`];
  const path = u.pathname.replace(/\/+$/, "");
  const out = new Set();
  for (const proto of ["https:", "http:"]) for (const h of hosts) for (const p of [path, `${path}/`]) out.add(`${proto}//${h}${p}`);
  return [...out];
}

export function decodeTokenUrl(url) {
  const m = TOKEN_URL.exec(url || "");
  if (!m) return null;
  let decoded;
  try { decoded = atob(decodeURIComponent(m[2]).replace(/-/g, "+").replace(/_/g, "/")); } catch { throw new Error("BAD_TOKEN_FORMAT"); }
  const [signature, token, privateToken] = decoded.split(":::");
  if (!token || !/^[\w-]{8,128}$/.test(token)) throw new Error("BAD_TOKEN_FORMAT");
  return { signature, token, privateToken: privateToken || undefined };
}

export const signedFor = (signature, siteUrl, passport) => !!passport && siteVariants(siteUrl).some((v) => md5(v + passport) === signature);

/** Kept for tests and older callers. */
export function parseLaunchRedirect(redirectUrl, siteUrl, passport) {
  const d = decodeTokenUrl(redirectUrl);
  return d ? { token: d.token, privateToken: d.privateToken, verified: signedFor(d.signature, siteUrl, passport) } : null;
}

