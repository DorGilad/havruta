/** Pure part of key-bound staff verification, kept apart so the feed does not load nostr-tools for it. */
/** What the reader can say about an author who claims a staff name. */
export type StaffStatus = "verified" | "name" | "impostor" | "none";

/**
 * `roster`: staff names from my own Moodle. `keys`: verified key → staff name.
 * - signed by a verified key → "verified"
 * - the name is staff, and that person registered a key, but this post is signed by another key → "impostor"
 * - the name is staff and has no registered key → "name" (the older, weaker check)
 */
export function staffStatus(claimedName: string | undefined, authorPubkey: string, roster: string[], keys: Record<string, string>, normalise: (s: string) => string): StaffStatus {
  if (keys[authorPubkey]) return "verified";
  if (!claimedName) return "none";
  const n = normalise(claimedName);
  if (!roster.includes(n)) return "none";
  return Object.values(keys).some((k) => normalise(k) === n) ? "impostor" : "name";
}
