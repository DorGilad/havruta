import { afterEach, describe, expect, it } from "vitest";
import { linkTabs, withTabLock } from "../src/sync/tabs";

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

describe("tabs act as one", () => {
  let stop: (() => void) | undefined;
  afterEach(() => stop?.());

  function fakeApp(unlocked = true, lang = "he") {
    const subs = new Set<() => void>();
    const langSubs: ((l: string) => void)[] = [];
    const app = {
      unlocked, lang, locks: 0,
      deps: {
        isUnlocked: () => app.unlocked,
        subscribeVault: (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn); }; },
        lockVault: () => { app.unlocked = false; app.locks++; subs.forEach((f) => f()); },
        currentLang: () => app.lang,
        onLangChange: (fn: (l: string) => void) => { langSubs.push(fn); },
        setLang: (l: string) => { app.lang = l; langSubs.forEach((f) => f(l)); },
      },
      userLocks: () => { app.unlocked = false; subs.forEach((f) => f()); },
      userSetsLang: (l: string) => { app.lang = l; langSubs.forEach((f) => f(l)); },
    };
    return app;
  }

  it("locking here tells the other tabs; a lock from another tab locks here without echoing", async () => {
    const here = fakeApp();
    stop = linkTabs(here.deps);
    const other = new BroadcastChannel("havruta-tabs");
    const seen: unknown[] = [];
    other.onmessage = (e) => seen.push(e.data);
    here.userLocks();
    await tick();
    expect(seen).toEqual([{ type: "lock" }]);
    // Now unlock and receive a lock from elsewhere.
    here.unlocked = true;
    seen.length = 0;
    other.postMessage({ type: "lock" });
    await tick();
    expect(here.unlocked).toBe(false);
    expect(here.locks).toBe(1);
    expect(seen).toEqual([]);
    other.close();
  });

  it("follows a language change from another tab and passes its own on", async () => {
    const here = fakeApp(true, "he");
    stop = linkTabs(here.deps);
    const other = new BroadcastChannel("havruta-tabs");
    const seen: unknown[] = [];
    other.onmessage = (e) => seen.push(e.data);
    other.postMessage({ type: "lang", lang: "en" });
    await tick();
    expect(here.lang).toBe("en");
    expect(seen).toEqual([]); // not echoed back
    here.userSetsLang("he");
    await tick();
    expect(seen).toEqual([{ type: "lang", lang: "he" }]);
    other.postMessage({ type: "nonsense" });
    await tick();
    expect(here.lang).toBe("he");
    other.close();
  });
});

describe("one tab at a time", () => {
  it("runs work under a name one at a time; a non-waiting caller skips while busy", async () => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
    let running = 0, maxRunning = 0;
    const job = async () => { running++; maxRunning = Math.max(maxRunning, running); await tick(60); running--; return "done"; };
    const first = withTabLock("sync", job, { wait: true });
    await tick(40);
    const skipped = await withTabLock("sync", job, { wait: false });
    const queued = withTabLock("sync", job, { wait: true });
    expect(await first).toBe("done");
    expect(skipped).toBeNull();
    expect(await queued).toBe("done");
    expect(maxRunning).toBe(1);
    expect(store.size).toBe(0); // the lease is released
  });
});
