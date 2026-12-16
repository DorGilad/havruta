/**
 * MSAL v5 popups land back on our redirect URI and must hand the response to the main window
 * through the library's redirect bridge; running the whole app there would leave sign-in hanging.
 * MSAL's state is "<base64url JSON {id, meta}>|<app state>", which tells it apart from Dropbox's UUID state.
 */
export function isMsalReturn(loc: { hash: string; search: string } = location): boolean {
  for (const part of [loc.hash.replace(/^#/, ""), loc.search.replace(/^\?/, "")]) {
    const q = new URLSearchParams(part);
    const state = q.get("state");
    if (!state || !(q.has("code") || q.has("error"))) continue;
    try {
      const lib = state.split("|")[0].replace(/-/g, "+").replace(/_/g, "/");
      const json = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(lib), (c) => c.charCodeAt(0))));
      if (json && json.id && json.meta) return true;
    } catch { /* not MSAL */ }
  }
  return false;
}
