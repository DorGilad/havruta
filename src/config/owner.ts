/**
 * The project owner's PUBLIC key (Nostr), from the build variable VITE_ADMIN_PUBKEY (a GitHub
 * repository variable, not a secret: it is public by nature). Accepts npub… or 64-char hex.
 * The private key never appears in the code, the repository or CI.
 * When unset (local development, forks), every owner feature is off and does nothing.
 */
import { nip19 } from "nostr-tools";

export function normalizePubkey(raw: string | undefined | null): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  if (/^[0-9a-f]{64}$/i.test(v)) return v.toLowerCase();
  if (v.startsWith("npub1")) {
    try {
      const d = nip19.decode(v);
      return d.type === "npub" ? d.data : null;
    } catch { return null; }
  }
  return null;
}

export const ADMIN_PUBKEY: string | null = normalizePubkey(import.meta.env.VITE_ADMIN_PUBKEY as string | undefined);
export const ownerEnabled = () => ADMIN_PUBKEY !== null;

/** Optional Cloudflare Web Analytics token (public, like the beacon itself). */
export const CF_ANALYTICS_TOKEN: string | null = ((import.meta.env.VITE_CF_ANALYTICS_TOKEN as string | undefined) ?? "").trim() || null;
