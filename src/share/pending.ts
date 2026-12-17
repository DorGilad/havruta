/**
 * A shared item waiting to be saved: kept in this browser while the student sets up Havruta (or unlocks it),
 * then offered for import. Only the encoded payload is kept, and only for a day.
 */
const KEY = "havruta.pendingShare";
const TTL = 24 * 3600_000;

export function keepPending(payload: string, now = Date.now()) {
  try { localStorage.setItem(KEY, JSON.stringify({ p: payload, at: now })); } catch { /* storage blocked: nothing to keep */ }
}
export function pendingPayload(now = Date.now()): string | null {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || "null") as { p?: unknown; at?: unknown } | null;
    if (!j || typeof j.p !== "string" || typeof j.at !== "number") return null;
    if (now - j.at > TTL) { clearPending(); return null; }
    return j.p;
  } catch { return null; }
}
export function clearPending() { try { localStorage.removeItem(KEY); } catch { /* nothing to clear */ } }
