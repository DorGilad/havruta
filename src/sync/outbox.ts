import { isDemo } from "../demo/mode";
/** Outbox pattern: mutations queue in IndexedDB and flush when the network returns. */
import { db, type OutboxItem } from "../db/db";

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

export async function flushOutbox(): Promise<number> {
  if (flushing) return 0;
  flushing = true;
  let done = 0;
  try {
    for (const item of await db.outbox.orderBy("createdAt").toArray()) {
      if (!handlers[item.kind] && lazyHandlers[item.kind]) await lazyHandlers[item.kind]!().catch(() => {});
      const h = handlers[item.kind];
      if (!h) continue;
      try {
        await h(item.payload);
        await db.outbox.delete(item.id!);
        done++;
      } catch (e) {
        await db.outbox.update(item.id!, { attempts: item.attempts + 1, lastError: String(e) });
        if (item.attempts + 1 >= 10) await db.outbox.delete(item.id!); // give up after 10 tries
      }
    }
  } finally {
    flushing = false;
  }
  return done;
}

export function startOutbox() {
  if (isDemo()) return; // nothing queued in the demo is ever sent
  window.addEventListener("online", () => void flushOutbox());
  setInterval(() => { if (navigator.onLine) void flushOutbox(); }, 60_000);
  void flushOutbox();
}
