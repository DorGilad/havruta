import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { backoffMs, BASE_MS, describeItem, MAX_ATTEMPTS, MAX_MS, outboxState } from "../src/sync/backoff";
import { db } from "../src/db/db";
import { dropItem, flushOutbox, registerOutboxHandler, retryNow } from "../src/sync/outbox";

describe("outbox backoff", () => {
  it("doubles the wait up to a cap, with jitter between half and all of it", () => {
    expect(backoffMs(1, 0)).toBe(BASE_MS / 2);
    expect(backoffMs(1, 0.999999)).toBeLessThanOrEqual(BASE_MS);
    expect(backoffMs(3, 0)).toBe(BASE_MS * 2);
    expect(backoffMs(40, 0.5)).toBeLessThanOrEqual(MAX_MS);
    const spread = new Set(Array.from({ length: 50 }, () => backoffMs(4)));
    expect(spread.size).toBeGreaterThan(10);
  });

  it("names items and their state", () => {
    expect(describeItem({ kind: "nostr-publish", payload: { kind: 1, tags: [["k", "kanban"]] } })).toBe("kanban");
    expect(describeItem({ kind: "nostr-publish", payload: { kind: 1, tags: [["g", "x"]] } })).toBe("groupPost");
    expect(describeItem({ kind: "nostr-publish", payload: { kind: 1059, tags: [] } })).toBe("report");
    expect(describeItem({ kind: "cloud-backup", payload: {} })).toBe("cloud-backup");
    expect(outboxState({ attempts: 0 }, 5)).toBe("waiting");
    expect(outboxState({ attempts: 2, nextAt: 10 }, 5)).toBe("retrying");
    expect(outboxState({ attempts: MAX_ATTEMPTS }, 5)).toBe("failed");
  });
});

describe("outbox queue", () => {
  let fail = true;
  let sent = 0;
  beforeEach(async () => {
    await db.outbox.clear(); await db.posts.clear();
    fail = true; sent = 0;
    registerOutboxHandler("cloud-backup", async () => { if (fail) throw new Error("offline relay"); sent++; });
  });

  it("waits after a failure instead of retrying at once, and retry-now skips the wait", async () => {
    const id = (await db.outbox.add({ kind: "cloud-backup", payload: {}, createdAt: Date.now(), attempts: 0 })) as number;
    await flushOutbox();
    let it = (await db.outbox.get(id))!;
    expect(it.attempts).toBe(1);
    expect(it.nextAt!).toBeGreaterThan(Date.now());
    await flushOutbox(); // still waiting: not tried again
    expect((await db.outbox.get(id))!.attempts).toBe(1);
    fail = false;
    await retryNow(id);
    expect(sent).toBe(1);
    expect(await db.outbox.get(id)).toBeUndefined();
  });

  it("keeps an item that failed too often instead of dropping it", async () => {
    const id = (await db.outbox.add({ kind: "cloud-backup", payload: {}, createdAt: Date.now(), attempts: MAX_ATTEMPTS - 1 })) as number;
    await flushOutbox();
    const it = (await db.outbox.get(id))!;
    expect(it.attempts).toBe(MAX_ATTEMPTS);
    expect(outboxState(it, Date.now())).toBe("failed");
    await db.outbox.update(id, { nextAt: 0 });
    await flushOutbox(); // failed items wait for the person
    expect((await db.outbox.get(id))!.attempts).toBe(MAX_ATTEMPTS);
    await retryNow(id);
    expect((await db.outbox.get(id))!.attempts).toBe(MAX_ATTEMPTS);
  });

  it("deleting a queued post removes the unsent post too", async () => {
    await db.posts.put({ id: "ev1", courseHash: "c", kind: "question", author: "me", body: "x", tags: [], createdAt: 1, upvotes: 0, pending: true });
    const id = (await db.outbox.add({ kind: "nostr-publish", payload: { id: "ev1", kind: 1, tags: [] }, createdAt: Date.now(), attempts: 3 })) as number;
    await dropItem(id);
    expect(await db.outbox.count()).toBe(0);
    expect(await db.posts.get("ev1")).toBeUndefined();
  });
});
