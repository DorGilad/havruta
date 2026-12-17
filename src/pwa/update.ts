import { registerSW } from "virtual:pwa-register";

/**
 * A new version is installed in the background but takes over only when the person says so,
 * so an update never reloads the page in the middle of writing a post or a call in a study room.
 */
let apply: ((reload?: boolean) => Promise<void>) | null = null;
let ready = false;
const listeners = new Set<() => void>();

export function startServiceWorker() {
  apply = registerSW({
    immediate: true,
    onNeedRefresh() { ready = true; listeners.forEach((l) => l()); },
    onRegisteredSW(_url, reg) {
      // Look for a new version every hour while the app stays open.
      if (reg) setInterval(() => { if (navigator.onLine) void reg.update().catch(() => {}); }, 60 * 60_000);
    },
  });
}

export const updateReady = () => ready;
export function onUpdateReady(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export async function applyUpdate() { await apply?.(true); }
