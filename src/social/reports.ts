/**
 * "Report to the owner": a report-v1 note, sealed and gift-wrapped (NIP-44 + NIP-59) to ADMIN_PUBKEY.
 * Relays see only a wrapper from a throwaway key, addressed to the owner. By default the seal is signed
 * with another throwaway key too, so not even the owner learns who reported. The reporter can choose
 * to sign with their own Havruta key instead.
 */
import { generateSecretKey, type Event } from "nostr-tools";
import { unwrapEvent, wrapEvent } from "nostr-tools/nip59";
import { getKV, setKV } from "../db/db";
import { ADMIN_PUBKEY } from "../config/owner";
import { enqueue } from "../sync/outbox";
import type { ReasonCode } from "./moderation";

export const REPORT_KIND = 1984; // NIP-56 reporting, inside the encrypted rumor
export type ReportTarget = "post" | "reply" | "user" | "past_exam" | "group_message";
export type ReportCategory = "spam" | "harassment" | "impersonation" | "copyright" | "other";

export interface ReportV1 {
  type: "report-v1";
  targetType: ReportTarget;
  targetPubkey: string;
  eventId?: string;
  courseHash?: string;
  category: ReportCategory;
  details?: string;
  excerpt?: string;
  includeReporterPubkey: boolean;
  reporterPubkey?: string;
}

const clean = (s: string | undefined, max: number) => (s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max) || undefined;

export function makeReport(r: Omit<ReportV1, "type">): ReportV1 {
  return {
    type: "report-v1",
    targetType: r.targetType,
    targetPubkey: r.targetPubkey,
    eventId: r.eventId,
    courseHash: r.courseHash,
    category: r.category,
    details: clean(r.details, 500),
    excerpt: clean(r.excerpt, 280),
    includeReporterPubkey: !!r.includeReporterPubkey,
    reporterPubkey: r.includeReporterPubkey ? r.reporterPubkey : undefined,
  };
}

/** Wraps a report for the owner. With no own key, the seal is signed by a throwaway key (anonymous). */
export function wrapReport(report: ReportV1, adminPk: string, ownSk?: Uint8Array): Event {
  const senderSk = report.includeReporterPubkey && ownSk ? ownSk : generateSecretKey();
  return wrapEvent({ kind: REPORT_KIND, content: JSON.stringify(report), tags: [["t", "havruta-report"]] }, senderSk, adminPk);
}

/** Owner side: opens a wrapper with the admin key. Returns null for anything that is not a valid report. */
export function openReport(wrap: Event, adminSk: Uint8Array): { report: ReportV1; sealedBy: string; at: number } | null {
  try {
    const rumor = unwrapEvent(wrap, adminSk);
    if (rumor.kind !== REPORT_KIND) return null;
    const r = JSON.parse(rumor.content);
    if (r?.type !== "report-v1" || typeof r.targetPubkey !== "string") return null;
    return { report: makeReport(r), sealedBy: rumor.pubkey, at: rumor.created_at };
  } catch { return null; }
}

const COOLDOWN_MS = 60_000;

/** Queues a report (sent when online). Refuses a second report of the same item within a minute. */
export async function sendReport(r: Omit<ReportV1, "type">, ownSk?: Uint8Array, now = Date.now()): Promise<"sent" | "cooldown" | "disabled"> {
  if (!ADMIN_PUBKEY) return "disabled";
  const key = `report.last.${r.eventId ?? r.targetPubkey}`;
  const last = await getKV<number>(key, 0);
  if (now - last < COOLDOWN_MS) return "cooldown";
  await setKV(key, now);
  await enqueue("nostr-publish", wrapReport(makeReport(r), ADMIN_PUBKEY, ownSk));
  return "sent";
}

export type { ReasonCode };
