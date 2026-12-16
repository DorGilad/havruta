/**
 * Pairing a phone from a computer that is already connected, with no server.
 *
 * The computer shows a QR code with a link to Havruta whose #fragment holds the Moodle connections
 * (institution, address, token), encrypted with AES-GCM under a key derived (PBKDF2) from a 6-digit
 * code shown next to the QR, never inside it. The fragment is not sent to any server (not even
 * GitHub Pages), the phone removes it from the address bar at once, and a photo of the QR alone
 * is not enough. The link expires after 10 minutes.
 */
const ITER = 250_000;
const TTL = 10 * 60 * 1000;
const PENDING = "havruta.pair";
const enc = new TextEncoder();

export interface PairedAccount { institutionId: string; siteUrl: string; token: string }

const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function keyFor(code: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey("raw", enc.encode(code), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: ITER, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export function newPairCode(): string {
  return String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
}

export async function makePairLink(accounts: PairedAccount[], code: string, appUrl: string, now = Date.now()): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = JSON.stringify({ v: 1, exp: now + TTL, a: accounts.map((a) => [a.institutionId, a.siteUrl, a.token]) });
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyFor(code, salt), enc.encode(body)));
  const blob = new Uint8Array(salt.length + iv.length + ct.length);
  blob.set(salt); blob.set(iv, 16); blob.set(ct, 28);
  return `${appUrl.replace(/#.*$/, "")}#pair=${b64u(blob)}`;
}

/** Throws BAD_CODE (wrong code or damaged link) or EXPIRED. */
export async function openPairLink(blob: string, code: string, now = Date.now()): Promise<PairedAccount[]> {
  let body: { v: number; exp: number; a: [string, string, string][] };
  try {
    const raw = unb64u(blob);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(16, 28) }, await keyFor(code.replace(/\D/g, ""), raw.slice(0, 16)), raw.slice(28));
    body = JSON.parse(new TextDecoder().decode(pt));
  } catch { throw new Error("BAD_CODE"); }
  if (now > body.exp) throw new Error("EXPIRED");
  return body.a.map(([institutionId, siteUrl, token]) => ({ institutionId, siteUrl, token }));
}

/** On load: move a #pair= link into this tab's session and clean the address bar. */
export function capturePairLink(): boolean {
  const m = location.hash.match(/^#pair=([\w-]+)/);
  if (!m) return false;
  sessionStorage.setItem(PENDING, JSON.stringify({ blob: m[1], tries: 0 }));
  history.replaceState(null, "", location.pathname + location.search + "#/");
  return true;
}

export function pendingPair(): { blob: string; tries: number } | null {
  try { return JSON.parse(sessionStorage.getItem(PENDING) ?? "null"); } catch { return null; }
}
export function notePairTry() {
  const p = pendingPair();
  if (!p) return 0;
  if (p.tries + 1 >= 5) { clearPair(); return 5; }
  sessionStorage.setItem(PENDING, JSON.stringify({ ...p, tries: p.tries + 1 }));
  return p.tries + 1;
}
export const clearPair = () => sessionStorage.removeItem(PENDING);
