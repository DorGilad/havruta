import { isDemo } from "../demo/mode";
/** Outbox pattern: mutations queue in IndexedDB and flush when the network returns. */
import { db, type OutboxItem } from "../db/db";
import { backoffMs, MAX_ATTEMPTS } from "./backoff";
import { withTabLock } from "./tabs";

type Handler = (payload: any) => Promise<void>;
const handlers: Partial<Record<OutboxItem["kind"], Handler>> = {};
/** Handlers that live in modules loaded on demand: imported the first time a queued item needs them. */
const lazyHandlers: Partial<Record<OutboxItem["kind"], () => Promise<unknown>>> = {
  "nostr-publish": () => import("../social/nostr"),
};
let flushing = false;

export function registerOutboxHandler(kind: OutboxItem["kind"], h: Handler) { handlers[kind] = h; }

export async function enqueue(kind: OutboxItem["kind"], payload: unknown) {
  await db.outbox.add({ kind, payload, createdAt: Date.now(), attempts: 0 });
  if (navigator.onLine) void flushOutbox();
}

/**
 * Send what is due. Failed items wait longer each time (with jitter); after MAX_ATTEMPTS they stay
 * as "failed" until the person retries or deletes them, so nothing is dropped without them knowing.
 * `force` sends the given items now, whatever their wait.
 */
export async function flushOutbox(force: number[] = []): Promise<number> {
  // Only one tab sends at a time; the others skip this round (a forced retry waits its turn).
  return (await withTabLock("havruta-outbox", () => flushLocked(force), { wait: force.length > 0 })) ?? 0;
}

async function flushLocked(force: number[]): Promise<number> {
  if (flushing) return 0;
  flushing = true;
  let done = 0;
  try {
    const now = Date.now();
    for (const item of await db.outbox.orderBy("createdAt").toArray()) {
      const forced = force.includes(item.id!);
      if (!forced && (item.attempts >= MAX_ATTEMPTS || (item.nextAt ?? 0) > now)) continue;
      if (!handlers[item.kind] && lazyHandlers[item.kind]) await lazyHandlers[item.kind]!().catch(() => {});
      const h = handlers[item.kind];
      if (!h) continue;
      try {
        await h(item.payload);
        await db.outbox.delete(item.id!);
        done++;
      } catch (e) {
        const attempts = forced ? Math.min(item.attempts, MAX_ATTEMPTS - 1) + 1 : item.attempts + 1;
        await db.outbox.update(item.id!, { attempts, lastError: String(e).slice(0, 300), nextAt: Date.now() + backoffMs(attempts) });
      }
    }
  } finally {
    flushing = false;
  }
  return done;
}

export async function retryNow(id: number) { return flushOutbox([id]); }

/** Remove a queued item. A post that never left this device is removed with it. */
export async function dropItem(id: number) {
  const item = await db.outbox.get(id);
  if (!item) return;
  await db.transaction("rw", db.outbox, db.posts, async () => {
    await db.outbox.delete(id);
    const ev = item.payload as { id?: string; kind?: number };
    if (item.kind === "nostr-publish" && ev.kind === 1 && ev.id && (await db.posts.get(ev.id))?.pending) await db.posts.delete(ev.id);
  });
}

export function startOutbox() {
  if (isDemo()) return; // nothing queued in the demo is ever sent
  window.addEventListener("online", () => void flushOutbox());
  setInterval(() => { if (navigator.onLine) void flushOutbox(); }, 15_000);
  void flushOutbox();
}
