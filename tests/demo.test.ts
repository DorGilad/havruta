import "fake-indexeddb/auto";
import { describe, expect, it, beforeEach } from "vitest";

// A tiny sessionStorage for the node test environment.
const store = new Map<string, string>();
(globalThis as any).sessionStorage = {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k), clear: () => store.clear(),
};

import { DEMO_DB, REAL_DB, dbName, isDemo, demoPin } from "../src/demo/mode";
import { HavrutaDB } from "../src/db/db";

describe("demo mode isolation", () => {
  beforeEach(() => store.clear());

  it("uses a separate database name only while the flag is set", () => {
    expect(isDemo()).toBe(false);
    expect(dbName()).toBe(REAL_DB);
    store.set("havruta.demo", "1");
    expect(isDemo()).toBe(true);
    expect(dbName()).toBe(DEMO_DB);
    expect(DEMO_DB).not.toBe(REAL_DB);
  });

  it("writing and wiping demo data leaves the real database as it was", async () => {
    const real = new HavrutaDB(REAL_DB);
    await real.courses.put({ id: "real:1", accountId: "real", moodleId: 1, shortname: "X", fullname: "Real course", courseHash: "h", lastSync: 1 });
    await real.kv.put({ key: "grades.meta", value: { "real:1": { credits: 3 } }, updatedAt: 1 });

    store.set("havruta.demo", "1");
    const demo = new HavrutaDB(dbName());
    await demo.courses.bulkPut([{ id: "demo:1", accountId: "demo", moodleId: 1, shortname: "D", fullname: "Demo", courseHash: "d", lastSync: 1 }]);
    await demo.kv.put({ key: "grades.meta", value: { "demo:1": { credits: 5 } }, updatedAt: 1 });
    expect(await demo.courses.count()).toBe(1);
    await demo.delete();

    expect((await real.courses.toArray()).map((c) => c.id)).toEqual(["real:1"]);
    expect((await real.kv.get("grades.meta"))?.value).toEqual({ "real:1": { credits: 3 } });
    real.close();
  });

  it("keeps one throwaway PIN per tab", () => {
    const a = demoPin();
    expect(a).toMatch(/^[0-9a-f]{24}$/);
    expect(demoPin()).toBe(a);
  });
});
