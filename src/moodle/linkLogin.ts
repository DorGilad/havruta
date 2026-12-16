/**
 * Connecting without the extension (works on phones): "copy the app link".
 *
 * Moodle's admin/tool/mobile/launch.php, when called with confirmed=1, ends on a page with a
 * "Click here to launch the app" link to moodlemobile://token=BASE64(md5(wwwroot+passport):::TOKEN).
 * The student long-presses (phone) or right-clicks (computer) that link, copies it, and pastes it
 * here. The passport is ours and one-time, so a pasted link is accepted only if Moodle signed it
 * for this request. Nothing leaves the browser except the normal Moodle login.
 */
import { decodeTokenUrl, signedFor } from "../../extension/token.js";

const KEY = "havruta.linkLogin";
const TTL = 30 * 60 * 1000;

interface Pending { siteUrl: string; passport: string; at: number }

export function startLinkLogin(siteUrl: string, ssoWantsUrl?: string): string {
  const site = siteUrl.trim().replace(/\/+$/, "");
  const passport = Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) => n.toString(36)).join("");
  // localStorage, not sessionStorage: on phones the tab can be reloaded while the student logs in.
  localStorage.setItem(KEY, JSON.stringify({ siteUrl: site, passport, at: Date.now() } satisfies Pending));
  const q = new URLSearchParams({ service: "moodle_mobile_app", passport, urlscheme: "moodlemobile", confirmed: "1" });
  const launch = `${site}/admin/tool/mobile/launch.php?${q}`;
  return ssoWantsUrl ? `${site}${ssoWantsUrl}${encodeURIComponent(launch)}` : launch;
}

export function pendingLinkLogin(): Pending | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "null") as Pending | null;
    return p && Date.now() - p.at < TTL ? p : null;
  } catch { return null; }
}

export const clearLinkLogin = () => localStorage.removeItem(KEY);

/** True when the text looks like a pasted app link (so the token field can react to it). */
export const looksLikeAppLink = (text: string) => /^[a-z][a-z0-9+.-]*:\/\/token=/i.test(text.trim());

/**
 * Reads a pasted moodlemobile://token=… link.
 * Throws NO_PENDING (no request started here or it expired), BAD_LINK, or WRONG_SITE (signed for
 * another site or another request).
 */
export function readAppLink(text: string, pending = pendingLinkLogin()): { siteUrl: string; token: string } {
  const decoded = (() => { try { return decodeTokenUrl(text.trim()); } catch { return null; } })();
  if (!decoded) throw new Error("BAD_LINK");
  if (!pending) throw new Error("NO_PENDING");
  if (!signedFor(decoded.signature, pending.siteUrl, pending.passport)) throw new Error("WRONG_SITE");
  return { siteUrl: pending.siteUrl, token: decoded.token };
}
