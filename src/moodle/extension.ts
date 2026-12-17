/** Talks to the Havruta browser extension (see /extension) through window.postMessage. */

/** Version of the extension zip this build of the site ships (kept in step with extension/manifest.json by a test). */
export const LATEST_EXTENSION = "0.6.0";

/** true when the installed extension is older than the one this site ships. */
export function extensionOutdated(installed: string | null, latest = LATEST_EXTENSION): boolean {
  if (!installed) return false;
  const a = installed.split(".").map(Number), b = latest.split(".").map(Number);
  for (let i = 0; i < 3; i++) { if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0); }
  return false;
}

export function extensionVersion(): string | null {
  return document.documentElement.dataset.havrutaExtension ?? null;
}

/** Resolves true once the extension's content script answers (or is already marked on <html>). */
export function detectExtension(timeoutMs = 800): Promise<boolean> {
  if (extensionVersion()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const onMsg = (e: MessageEvent) => {
      if (e.source === window && e.data?.type === "havruta:extension-ready") { cleanup(); resolve(true); }
    };
    const timer = setTimeout(() => { cleanup(); resolve(!!extensionVersion()); }, timeoutMs);
    const cleanup = () => { clearTimeout(timer); window.removeEventListener("message", onMsg); };
    window.addEventListener("message", onMsg);
    window.postMessage({ type: "havruta:ping-extension" }, location.origin);
  });
}

export class ExtensionTokenError extends Error {
  constructor(public code: string) { super(code); }
}

/** Ask the extension to fetch a Moodle mobile token for siteUrl. The user approves and logs in in a new tab. */
export function requestTokenViaExtension(siteUrl: string, timeoutMs = 10 * 60 * 1000): Promise<{ token: string; verified: boolean }> {
  const requestId = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const onMsg = (e: MessageEvent) => {
      const d = e.data;
      if (e.source !== window || d?.type !== "havruta:token-result" || d.requestId !== requestId) return;
      cleanup();
      if (d.ok && typeof d.token === "string") resolve({ token: d.token, verified: !!d.verified });
      else reject(new ExtensionTokenError(d.error ?? "UNKNOWN"));
    };
    const timer = setTimeout(() => { cleanup(); reject(new ExtensionTokenError("TIMEOUT")); }, timeoutMs);
    const cleanup = () => { clearTimeout(timer); window.removeEventListener("message", onMsg); };
    window.addEventListener("message", onMsg);
    window.postMessage({ type: "havruta:request-token", siteUrl, requestId }, location.origin);
  });
}
