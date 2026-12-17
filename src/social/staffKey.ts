/**
 * Key-bound staff verification.
 * A lecturer or TA pastes a short signed line into the description of their Moodle profile:
 *   havruta-staff-v1:<pubkey hex>:<course scope, 16 hex>:<signature hex>
 * The signature (Schnorr, the same key that signs their Havruta posts) covers the course, their Moodle
 * user id and the key. Each reader reads the line only from people their own Moodle lists as teaching
 * staff in the course, checks it, and then trusts posts signed by that key. A copied name is not enough.
 */
import { finalizeEvent, getEventHash, verifyEvent, type Event } from "nostr-tools";

const PREFIX = "havruta-staff-v1";
const KIND = 30_080; // never published: only used to sign a fixed message the same way posts are signed

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export async function courseScope(courseHash: string) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${PREFIX}|${courseHash}`))).slice(0, 16);
}
const message = (scope: string, moodleUserId: number, pubkey: string) => `${PREFIX}|${scope}|${moodleUserId}|${pubkey}`;
const template = (content: string) => ({ kind: KIND, created_at: 0, tags: [] as string[][], content });

/** The line a staff member pastes into their Moodle profile. */
export async function makeStaffLine(sk: Uint8Array, pubkey: string, courseHash: string, moodleUserId: number): Promise<string> {
  const scope = await courseScope(courseHash);
  const ev = finalizeEvent(template(message(scope, moodleUserId, pubkey)), sk);
  return `${PREFIX}:${pubkey}:${scope}:${ev.sig}`;
}

const LINE = /havruta-staff-v1:([0-9a-f]{64}):([0-9a-f]{16}):([0-9a-f]{128})/g;

/** Keys a staff member's profile text proves for this course and this Moodle user (usually zero or one). */
export async function keysFromProfile(text: string, courseHash: string, moodleUserId: number): Promise<string[]> {
  const scope = await courseScope(courseHash);
  const out: string[] = [];
  for (const m of text.matchAll(LINE)) {
    const [, pubkey, s, sig] = m;
    if (s !== scope) continue;
    const t = template(message(scope, moodleUserId, pubkey));
    const ev: Event = { ...t, pubkey, id: getEventHash({ ...t, pubkey }), sig };
    if (verifyEvent({ ...ev })) out.push(pubkey);
  }
  return [...new Set(out)];
}

export { staffStatus, type StaffStatus } from "./staffStatus";
