import { describe, expect, it } from "vitest";
import { finalizeEvent, generateSecretKey } from "nostr-tools";
import { MAX_RELAY_CHARS, SHARE_KIND, openShareEvent, parseRef, shareEvent } from "../src/share/relay";
import { decodeItem, encodeItem, relayShareUrl } from "../src/share/codec";

const item = { v: 1 as const, t: "deck" as const, title: "כרטיסיות גדולות", cards: Array.from({ length: 300 }, (_, i) => ({ f: `שאלה ${i} ${"x".repeat(1 + (i % 40))}`, b: `תשובה ${i}` })) };

describe("large items through the relays", () => {
  it("round-trips through an encrypted, throwaway-signed event", async () => {
    const payload = await encodeItem(item);
    const { event, ref } = await shareEvent(payload, 1000);
    expect(event.kind).toBe(SHARE_KIND);
    expect(event.content).not.toContain(payload.slice(1, 40)); // only ciphertext on the relay
    expect(JSON.stringify(event)).not.toContain("כרטיסיות");
    expect(parseRef(ref)?.id).toBe(event.id);
    expect(await decodeItem(await openShareEvent(event, ref))).toMatchObject(item);
    expect(relayShareUrl(ref, "https://x/")).toBe(`https://x/#/s/n/${ref}`);
    const two = await shareEvent(payload, 1000);
    expect(two.event.pubkey).not.toBe(event.pubkey); // a fresh key each time, not the student's identity
  });

  it("refuses a missing, swapped, tampered or wrongly keyed event", async () => {
    const { event, ref } = await shareEvent("zabc");
    await expect(openShareEvent(null, ref)).rejects.toThrow("GONE");
    const other = await shareEvent("zabc");
    await expect(openShareEvent(other.event, ref)).rejects.toThrow("GONE"); // a different event
    const fresh = JSON.parse(JSON.stringify(event)); // as it arrives from a relay
    await expect(openShareEvent({ ...fresh, content: fresh.content.slice(0, -2) + "AA" }, ref)).rejects.toThrow("GONE"); // signature breaks
    const forged = finalizeEvent({ kind: SHARE_KIND, created_at: 1, tags: [], content: event.content }, generateSecretKey());
    await expect(openShareEvent(forged, `${forged.id}~${ref.split("~")[1]}`)).resolves.toBe("zabc"); // the key, not the signer, is what matters
    const wrongKey = `${event.id}~${"A".repeat(43)}`;
    await expect(openShareEvent(event, wrongKey)).rejects.toThrow("BAD_KEY");
  });

  it("rejects malformed refs and oversized payloads", async () => {
    expect(parseRef("abc~def")).toBeNull();
    expect(parseRef(`${"a".repeat(64)}#${"A".repeat(43)}`)).toBeNull();
    expect(parseRef(`${"a".repeat(64)}~${"A".repeat(43)}`)).not.toBeNull();
    await expect(openShareEvent(null, "nope")).rejects.toThrow("BAD_FORMAT");
    await expect(shareEvent("z" + "a".repeat(MAX_RELAY_CHARS))).rejects.toThrow("TOO_LARGE");
  });
});
