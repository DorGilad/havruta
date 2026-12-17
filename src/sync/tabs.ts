import { parseJson } from "../lib/safe";
/**
 * Keeping several open tabs of Havruta in step.
 * - Locking the vault in one tab locks every tab (and clears the key from their memory).
 * - A language change in one tab follows in the others (theme and density already follow via localStorage).
 * - Work that must not run twice at once (cloud sync, sending the outbox) runs under a lock shared by all tabs.
 * BroadcastChannel where available, the storage event otherwise; Web Locks where available, a localStorage lease otherwise.
 */
type Msg = { type: "lock" } | { type: "lang"; lang: string };

const CHANNEL = "havruta-tabs";
const FALLBACK_KEY = "havruta.tabmsg";
let channel: BroadcastChannel | null = null;
const handlers = new Set<(m: Msg) => void>();

function deliver(m: unknown) {
  const msg = m as Msg;
  if (!msg || typeof msg !== "object" || (msg.type !== "lock" && msg.type !== "lang")) return;
  handlers.forEach((h) => h(msg));
}

export function onTabMessage(h: (m: Msg) => void) { handlers.add(h); return () => { handlers.delete(h); }; }

export function postTabMessage(m: Msg) {
  if (channel) { channel.postMessage(m); return; }
  try {
    // The storage event fires in the other tabs only; a nonce makes repeated messages count.
    localStorage.setItem(FALLBACK_KEY, JSON.stringify({ ...m, n: Math.random() }));
  } catch { /* storage full or blocked */ }
}

let started = false;
export function startTabChannel() {
  if (started) return;
  started = true;
  if (typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (e) => deliver(e.data);
  } else if (typeof window !== "undefined") {
    window.addEventListener("storage", (e) => {
      if (e.key !== FALLBACK_KEY || !e.newValue) return;
      try { deliver(JSON.parse(e.newValue)); } catch { /* ignore */ }
    });
  }
}

// ---------- locks ----------

const LEASE_MS = 2 * 60_000;
const held = new Set<string>();

/**
 * Run `fn` while no other tab runs work under the same name.
 * wait: true queues behind the other tab; false skips (returns null) when it is busy.
 */
export async function withTabLock<T>(name: string, fn: () => Promise<T>, opts: { wait: boolean }): Promise<T | null> {
  const locks = typeof navigator !== "undefined" ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  if (locks?.request) {
    if (opts.wait) return locks.request(name, () => fn());
    return locks.request(name, { ifAvailable: true }, (lock) => (lock ? fn() : null));
  }
  if (typeof localStorage === "undefined") return memoryLock(name, fn, opts.wait);
  return leaseLock(name, fn, opts.wait);
}

/** No other tabs to coordinate with (no storage): one at a time within this page. */
const memQueue = new Map<string, Promise<unknown>>();
async function memoryLock<T>(name: string, fn: () => Promise<T>, wait: boolean): Promise<T | null> {
  const prev = memQueue.get(name);
  if (prev && !wait) return null;
  const run = (prev ?? Promise.resolve()).catch(() => {}).then(fn);
  const tail = run.catch(() => {}).finally(() => { if (memQueue.get(name) === tail) memQueue.delete(name); });
  memQueue.set(name, tail);
  return run;
}

/** Fallback for browsers without Web Locks: a lease in localStorage that expires if a tab dies holding it. */
async function leaseLock<T>(name: string, fn: () => Promise<T>, wait: boolean): Promise<T | null> {
  const key = `havruta.lease.${name}`;
  const me = Math.random().toString(36).slice(2);
  for (let tries = 0; ; tries++) {
    const cur = (() => { try { return JSON.parse(localStorage.getItem(key) ?? "null") as { id: string; until: number } | null; } catch { return null; } })();
    if (!held.has(name) && (!cur || cur.until < Date.now())) {
      localStorage.setItem(key, JSON.stringify({ id: me, until: Date.now() + LEASE_MS }));
      await new Promise((r) => setTimeout(r, 30)); // let a racing tab's write land, then check who won
      if (parseJson<{ id?: string } | null>(localStorage.getItem(key), null)?.id === me) break;
    }
    if (!wait || tries > 600) return null;
    await new Promise((r) => setTimeout(r, 200));
  }
  held.add(name);
  try { return await fn(); } finally {
    held.delete(name);
    if (parseJson<{ id?: string } | null>(localStorage.getItem(key), null)?.id === me) localStorage.removeItem(key);
  }
}

// ---------- wiring ----------

interface TabDeps {
  isUnlocked: () => boolean;
  subscribeVault: (fn: () => void) => () => void;
  lockVault: () => void;
  currentLang: () => string;
  onLangChange: (fn: (lng: string) => void) => void;
  setLang: (lng: string) => Promise<void> | void;
}

/** Connects the vault and the language to the other tabs. Returns a stop function (for tests). */
export function linkTabs(d: TabDeps): () => void {
  startTabChannel();
  let wasUnlocked = d.isUnlocked();
  let fromOtherTab = false;
  const stopVault = d.subscribeVault(() => {
    const now = d.isUnlocked();
    if (wasUnlocked && !now && !fromOtherTab) postTabMessage({ type: "lock" });
    wasUnlocked = now;
  });
  let remoteLang: string | null = null;
  d.onLangChange((lng) => { if (lng !== remoteLang) postTabMessage({ type: "lang", lang: lng }); remoteLang = null; });
  const stopMsgs = onTabMessage((m) => {
    if (m.type === "lock" && d.isUnlocked()) { fromOtherTab = true; try { d.lockVault(); } finally { fromOtherTab = false; } }
    if (m.type === "lang" && m.lang !== d.currentLang()) { remoteLang = m.lang; void d.setLang(m.lang); }
  });
  return () => { stopVault(); stopMsgs(); };
}
