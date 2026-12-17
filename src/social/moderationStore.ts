/**
 * Moderation state and rules, without any crypto library, so the first screen stays light.
 * Signature checks and loading live in moderation.ts, which loads after the first paint.
 */
export const MOD_KIND = 30078;
export const MOD_D = "havruta-global-moderation";
export type ReasonCode = "spam" | "harassment" | "impersonation" | "abuse" | "copyright" | "other";
export const REASON_CODES: ReasonCode[] = ["spam", "harassment", "impersonation", "abuse", "copyright", "other"];

export interface BlockedPubkey {
  pubkey: string;
  action: "hide_posts" | "app_lock";
  reasonCode: ReasonCode;
  publicNote?: string;
  expiresAt: number | null;
  addedAt: number;
}
export interface BlockedEvent { eventId: string; reasonCode: ReasonCode; addedAt: number }
export interface Announcement {
  id: string;
  level: "info" | "warning";
  titleHe: string; titleEn: string; bodyHe: string; bodyEn: string;
  expiresAt?: number | null;
}
export interface GlobalModerationListV1 {
  schemaVersion: 1;
  seq: number;
  updatedAt: number;
  blockedPubkeys: BlockedPubkey[];
  blockedEventIds: BlockedEvent[];
  announcement?: Announcement | null;
}

export const emptyList = (): GlobalModerationListV1 => ({ schemaVersion: 1, seq: 0, updatedAt: 0, blockedPubkeys: [], blockedEventIds: [], announcement: null });

export const isActive = (b: { expiresAt?: number | null }, now = Date.now()) => b.expiresAt == null || b.expiresAt > now;

export interface Enforcement {
  hiddenAuthors: Set<string>;
  hiddenEvents: Set<string>;
  locked: Map<string, BlockedPubkey>;
}
export function enforcement(list: GlobalModerationListV1, now = Date.now()): Enforcement {
  const active = list.blockedPubkeys.filter((b) => isActive(b, now));
  return {
    // app_lock also hides the author's posts.
    hiddenAuthors: new Set(active.map((b) => b.pubkey)),
    hiddenEvents: new Set(list.blockedEventIds.map((b) => b.eventId)),
    locked: new Map(active.filter((b) => b.action === "app_lock").map((b) => [b.pubkey, b])),
  };
}

/** Posts the owner's list hides. Filtering only: nothing is deleted from the device. */
export function filterModerated<T extends { id: string; author: string }>(items: T[], e: Enforcement): T[] {
  return items.filter((p) => !e.hiddenAuthors.has(p.author) && !e.hiddenEvents.has(p.id));
}


let current: GlobalModerationListV1 = emptyList();
const listeners = new Set<() => void>();
export const moderationList = () => current;
export const setModerationList = (l: GlobalModerationListV1) => { current = l; listeners.forEach((fn) => fn()); };
export const onModeration = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
