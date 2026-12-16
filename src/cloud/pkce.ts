/** OAuth 2.0 authorization-code + PKCE in a popup, for providers without a JS SDK (Dropbox). */
import { b64 } from "../crypto/vault";

export const redirectUri = () => `${location.origin}${location.pathname}`;

const b64url = (bytes: Uint8Array) => b64.encode(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function pkcePair() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  return { verifier, challenge };
}

/** Opens the authorize URL in a popup and resolves with the `code` sent back to our redirect page. */
export function authorizeInPopup(authorizeUrl: URL, state: string): Promise<string> {
  const popup = window.open(authorizeUrl.toString(), "havruta-oauth", "width=520,height=700");
  if (!popup) return Promise.reject(new Error("POPUP_BLOCKED"));
  return new Promise((resolve, reject) => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.data?.type !== "havruta:oauth" || e.data.state !== state) return;
      cleanup();
      if (e.data.code) resolve(e.data.code);
      else reject(new Error(e.data.error ?? "OAUTH_FAILED"));
    };
    const timer = setInterval(() => { if (popup.closed) { cleanup(); reject(new Error("CANCELLED")); } }, 500);
    const cleanup = () => { clearInterval(timer); window.removeEventListener("message", onMsg); };
    window.addEventListener("message", onMsg);
  });
}

/**
 * Runs at startup. If this window is an OAuth popup that just returned (?code=&state=),
 * hand the result to the opener and close. Returns true when it handled the page.
 */
export function handleOAuthReturn(): boolean {
  const q = new URLSearchParams(location.search);
  const state = q.get("state");
  if (!state || !(q.has("code") || q.has("error")) || !window.opener) return false;
  window.opener.postMessage({ type: "havruta:oauth", state, code: q.get("code"), error: q.get("error") }, location.origin);
  history.replaceState(null, "", location.pathname);
  window.close();
  return true;
}
