import { describe, expect, it, beforeEach } from "vitest";
import "fake-indexeddb/auto";
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage ??= { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { adminKeyMatches, parseSecret } from "../src/pages/AdminPage";
import { vault } from "../src/crypto/vault";
import { db } from "../src/db/db";
import { makeBackupFile, restoreBackupFile } from "../src/backup/localFile";
import { collectExtras } from "../src/moodle/pairing";

const sk = generateSecretKey();
const pk = getPublicKey(sk);

describe("admin gate", () => {
  it("opens only with the key matching the configured public key", () => {
    expect(adminKeyMatches(parseSecret(nip19.nsecEncode(sk)), pk)).toBe(true);
    expect(adminKeyMatches(parseSecret([...sk].map((b) => b.toString(16).padStart(2, "0")).join("")), pk)).toBe(true);
    expect(adminKeyMatches(generateSecretKey(), pk)).toBe(false);
    expect(adminKeyMatches(parseSecret("not a key"), pk)).toBe(false);
    expect(adminKeyMatches(sk, null)).toBe(false); // no owner configured
  });
});

describe("admin key isolation", () => {
  beforeEach(async () => { await db.delete(); await db.open(); await vault.create("pin-123456"); });
  it("is left out of vault exports, local backup files and phone pairing, and survives a restore", async () => {
    await vault.set("admin-nostr-sk", "ab".repeat(32));
    await vault.set("llm:anthropic", "key-x");
    const blob = (await vault.exportBlob())!;
    expect(Object.keys(blob.secrets)).not.toContain("admin-nostr-sk");
    expect(Object.keys(blob.secrets)).toContain("llm:anthropic");
    await vault.importBlob(blob);
    await vault.unlock("pin-123456");
    expect(await vault.get("admin-nostr-sk")).toBe("ab".repeat(32)); // kept locally
    const file = await makeBackupFile("long-password-1", true, 1000);
    expect(JSON.stringify(file)).not.toContain("admin-nostr-sk");
    const extras = await collectExtras({ prefs: true, groups: true, keys: true });
    expect(JSON.stringify(extras)).not.toContain("admin-nostr-sk");
    expect(restoreBackupFile).toBeTypeOf("function");
  });
});
