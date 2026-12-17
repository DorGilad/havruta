import { describe, expect, it } from "vitest";
import { generateSecretKey, getPublicKey, finalizeEvent } from "nostr-tools";
import { buildModerationEvent, emptyList, enforcement, filterModerated, isActive, pickNewest, privacyLint, verifyModerationEvent, MOD_KIND, type GlobalModerationListV1 } from "../src/social/moderation";
import { makeReport, openReport, wrapReport } from "../src/social/reports";
import { normalizePubkey } from "../src/config/owner";
import { nip19 } from "nostr-tools";

const adminSk = generateSecretKey();
const adminPk = getPublicKey(adminSk);
const user = "a".repeat(64);
const list = (seq: number, extra: Partial<GlobalModerationListV1> = {}): GlobalModerationListV1 => ({ ...emptyList(), seq, updatedAt: seq, ...extra });

describe("owner key", () => {
  it("accepts npub or hex and rejects anything else", () => {
    expect(normalizePubkey(adminPk.toUpperCase())).toBe(adminPk);
    expect(normalizePubkey(nip19.npubEncode(adminPk))).toBe(adminPk);
    expect(normalizePubkey("nsec1xyz")).toBeNull();
    expect(normalizePubkey("")).toBeNull();
  });
});

describe("signed moderation list", () => {
  it("accepts the owner's signature only", () => {
    const ev = buildModerationEvent(list(3), adminSk);
    expect(verifyModerationEvent(ev, adminPk)?.seq).toBe(3);
    const stranger = buildModerationEvent(list(9), generateSecretKey());
    expect(verifyModerationEvent(stranger, adminPk)).toBeNull();
    expect(verifyModerationEvent({ ...ev, content: JSON.stringify(list(99)) }, adminPk)).toBeNull(); // tampered
    expect(verifyModerationEvent({ ...ev, sig: "0".repeat(128) }, adminPk)).toBeNull();
    const wrongD = finalizeEvent({ kind: MOD_KIND, created_at: 1, tags: [["d", "other"]], content: JSON.stringify(list(5)) }, adminSk);
    expect(verifyModerationEvent(wrongD, adminPk)).toBeNull();
    expect(verifyModerationEvent(ev, null)).toBeNull(); // no owner configured: nothing applies
  });
  it("anti-rollback: the highest seq wins whatever the source order", () => {
    const relayOld = buildModerationEvent(list(4), adminSk, 2000);
    const fileNew = buildModerationEvent(list(7), adminSk, 1000);
    const forged = buildModerationEvent(list(50), generateSecretKey());
    expect(pickNewest([relayOld, fileNew, forged], adminPk)?.list.seq).toBe(7);
    expect(pickNewest([fileNew, relayOld], adminPk)?.list.seq).toBe(7);
    expect(pickNewest([forged], adminPk)).toBeNull();
  });
  it("temporary bans expire; permanent ones stay", () => {
    expect(isActive({ expiresAt: 1000 }, 2000)).toBe(false);
    expect(isActive({ expiresAt: null }, 2000)).toBe(true);
    const e = enforcement(list(1, { blockedPubkeys: [
      { pubkey: user, action: "hide_posts", reasonCode: "spam", expiresAt: 1000, addedAt: 0 },
      { pubkey: "b".repeat(64), action: "app_lock", reasonCode: "abuse", expiresAt: null, addedAt: 0 },
    ] }), 2000);
    expect(e.hiddenAuthors.has(user)).toBe(false);
    expect(e.locked.has("b".repeat(64))).toBe(true);
  });
  it("hides blocked authors and events without deleting anything", () => {
    const e = enforcement(list(1, { blockedPubkeys: [{ pubkey: user, action: "hide_posts", reasonCode: "spam", expiresAt: null, addedAt: 0 }], blockedEventIds: [{ eventId: "c".repeat(64), reasonCode: "copyright", addedAt: 0 }] }));
    const posts = [{ id: "1", author: user }, { id: "c".repeat(64), author: "d".repeat(64) }, { id: "3", author: "d".repeat(64) }];
    expect(filterModerated(posts, e).map((p) => p.id)).toEqual(["3"]);
    expect(posts).toHaveLength(3);
  });
  it("warns about emails and phone numbers in public notes", () => {
    expect(privacyLint("spam bot")).toEqual([]);
    expect(privacyLint("contact x@y.com")).toContain("email");
    expect(privacyLint("call 054-123-4567")).toContain("phone");
  });
});

describe("encrypted reports", () => {
  const base = { targetType: "post" as const, targetPubkey: user, eventId: "c".repeat(64), category: "spam" as const, details: "x".repeat(900), excerpt: "y".repeat(900) };
  it("only the owner's key opens a report; texts are capped", () => {
    const wrap = wrapReport(makeReport({ ...base, includeReporterPubkey: false }), adminPk);
    expect(wrap.kind).toBe(1059);
    expect(wrap.content).not.toContain("spam");
    const opened = openReport(wrap, adminSk)!;
    expect(opened.report.details).toHaveLength(500);
    expect(opened.report.excerpt).toHaveLength(280);
    expect(openReport(wrap, generateSecretKey())).toBeNull();
  });
  it("anonymous by default: the seal is not signed by the reporter", () => {
    const mySk = generateSecretKey(); const myPk = getPublicKey(mySk);
    const anon = openReport(wrapReport(makeReport({ ...base, includeReporterPubkey: false, reporterPubkey: myPk }), adminPk, mySk), adminSk)!;
    expect(anon.sealedBy).not.toBe(myPk);
    expect(anon.report.reporterPubkey).toBeUndefined();
    const named = openReport(wrapReport(makeReport({ ...base, includeReporterPubkey: true, reporterPubkey: myPk }), adminPk, mySk), adminSk)!;
    expect(named.sealedBy).toBe(myPk);
  });
});

import { normalizePubkey as np } from "../src/config/owner";
describe("npub decoding without a library", () => {
  it("matches nostr-tools for real keys and rejects bad checksums", () => {
    for (const hex of ["0".repeat(64), "f".repeat(64), "3bf0c63fcb93463407af97a5e5ee64fa883d107ef9e558472c4eb9aaaefa459d"]) {
      const npub = nip19.npubEncode(hex);
      expect(np(npub)).toBe(hex);
      expect(np(npub.slice(0, -1) + (npub.endsWith("q") ? "p" : "q"))).toBeNull();
    }
    expect(np(nip19.noteEncode("a".repeat(64)))).toBeNull();
  });
});
