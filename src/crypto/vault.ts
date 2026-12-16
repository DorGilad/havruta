/**
 * Zero-knowledge local vault: PBKDF2(SHA-256, 310k) -> AES-GCM-256.
 * Secrets (Moodle tokens, AI API keys) are stored only as encrypted blobs.
 * The derived key lives in memory while unlocked and is never persisted.
 */
import { db, getKV, setKV } from "../db/db";

const ITERATIONS = 310_000;
const enc = new TextEncoder();
const dec = new TextDecoder();

export const b64 = {
  encode(buf: ArrayBuffer | Uint8Array): string {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let s = "";
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  },
  decode(s: string): Uint8Array<ArrayBuffer> {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  },
};

export async function deriveKey(pin: string, salt: Uint8Array<ArrayBuffer>, iterations = ITERATIONS): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export interface Sealed { iv: string; ct: string }

export async function seal(key: CryptoKey, plaintext: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plaintext));
  return { iv: b64.encode(iv), ct: b64.encode(ct) };
}

export async function open(key: CryptoKey, s: Sealed): Promise<string> {
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64.decode(s.iv) }, key, b64.decode(s.ct));
  return dec.decode(pt);
}

interface VaultMeta { salt: string; iterations: number; check: Sealed }
interface VaultBlob { meta: VaultMeta; secrets: Record<string, Sealed> }

let sessionKey: CryptoKey | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export const vault = {
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  isUnlocked: () => sessionKey !== null,
  async exists() { return (await getKV<VaultMeta | null>("vault.meta", null)) !== null; },

  async create(pin: string) {
    if (pin.length < 6) throw new Error("PIN_TOO_SHORT");
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveKey(pin, salt);
    const meta: VaultMeta = { salt: b64.encode(salt), iterations: ITERATIONS, check: await seal(key, "havruta-ok") };
    await setKV("vault.meta", meta);
    await setKV("vault.secrets", {});
    sessionKey = key;
    notify();
  },

  async unlock(pin: string) {
    const meta = await getKV<VaultMeta | null>("vault.meta", null);
    if (!meta) throw new Error("NO_VAULT");
    const key = await deriveKey(pin, b64.decode(meta.salt), meta.iterations);
    try {
      if ((await open(key, meta.check)) !== "havruta-ok") throw new Error();
    } catch {
      throw new Error("BAD_PIN");
    }
    sessionKey = key;
    notify();
  },

  lock() { sessionKey = null; notify(); },

  async set(name: string, value: string) {
    if (!sessionKey) throw new Error("LOCKED");
    const secrets = await getKV<Record<string, Sealed>>("vault.secrets", {});
    secrets[name] = await seal(sessionKey, value);
    await setKV("vault.secrets", secrets);
  },

  async get(name: string): Promise<string | null> {
    if (!sessionKey) throw new Error("LOCKED");
    const secrets = await getKV<Record<string, Sealed>>("vault.secrets", {});
    return secrets[name] ? open(sessionKey, secrets[name]) : null;
  },

  async remove(name: string) {
    const secrets = await getKV<Record<string, Sealed>>("vault.secrets", {});
    delete secrets[name];
    await setKV("vault.secrets", secrets);
  },

  async list(): Promise<string[]> {
    return Object.keys(await getKV<Record<string, Sealed>>("vault.secrets", {}));
  },

  /** Encrypt any JSON with the session key (used for grades in cloud backups). */
  async sealJSON(value: unknown): Promise<Sealed> {
    if (!sessionKey) throw new Error("LOCKED");
    return seal(sessionKey, JSON.stringify(value));
  },

  /** Returns null when this vault's key cannot open it (another vault, or locked). */
  async openJSON<T>(s: Sealed): Promise<T | null> {
    if (!sessionKey) return null;
    try { return JSON.parse(await open(sessionKey, s)) as T; } catch { return null; }
  },

  /** Encrypted blob safe to upload to OneDrive (zero-knowledge: useless without the PIN). */
  async exportBlob(): Promise<VaultBlob | null> {
    const meta = await getKV<VaultMeta | null>("vault.meta", null);
    if (!meta) return null;
    return { meta, secrets: await getKV<Record<string, Sealed>>("vault.secrets", {}) };
  },

  async importBlob(blob: VaultBlob) {
    await setKV("vault.meta", blob.meta);
    await setKV("vault.secrets", blob.secrets);
    sessionKey = null;
    notify();
  },

  async wipe() {
    await db.kv.bulkDelete(["vault.meta", "vault.secrets"]);
    sessionKey = null;
    notify();
  },
};
