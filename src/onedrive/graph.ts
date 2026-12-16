/**
 * OneDrive sync through Microsoft Graph, browser-only (MSAL auth code + PKCE, no client secret).
 * Data lives in the app's special folder (approot) — the app cannot see the rest of the user's drive.
 */
import { PublicClientApplication, InteractionRequiredAuthError, type AccountInfo } from "@azure/msal-browser";
import { exportSnapshot, getKV, importSnapshot, setKV, type Snapshot } from "../db/db";
import { vault } from "../crypto/vault";

const SCOPES = ["Files.ReadWrite.AppFolder", "User.Read"];
const GRAPH = "https://graph.microsoft.com/v1.0";
const BACKUP = "havruta-backup.json";
const VAULT = "havruta-vault.json";

let pca: PublicClientApplication | null = null;

export async function msalClientId(): Promise<string> {
  return (await getKV<string>("settings.msalClientId", "")) || import.meta.env.VITE_MSAL_CLIENT_ID || "";
}

async function app(): Promise<PublicClientApplication> {
  if (pca) return pca;
  const clientId = await msalClientId();
  if (!clientId) throw new Error("NO_CLIENT_ID");
  pca = new PublicClientApplication({
    auth: { clientId, authority: "https://login.microsoftonline.com/common", redirectUri: `${location.origin}${location.pathname}` },
    cache: { cacheLocation: "localStorage" },
  });
  await pca.initialize();
  await pca.handleRedirectPromise().catch(() => null);
  return pca;
}

export function resetMsal() { pca = null; }

export async function currentAccount(): Promise<AccountInfo | null> {
  try { return (await app()).getAllAccounts()[0] ?? null; } catch { return null; }
}

export async function signIn(): Promise<AccountInfo> {
  const res = await (await app()).loginPopup({ scopes: SCOPES, prompt: "select_account" });
  return res.account;
}

export async function signOut() {
  const a = await app();
  const account = a.getAllAccounts()[0];
  if (account) await a.logoutPopup({ account });
}

async function token(): Promise<string> {
  const a = await app();
  const account = a.getAllAccounts()[0];
  if (!account) throw new Error("NOT_SIGNED_IN");
  try {
    return (await a.acquireTokenSilent({ scopes: SCOPES, account })).accessToken;
  } catch (e) {
    if (e instanceof InteractionRequiredAuthError) return (await a.acquireTokenPopup({ scopes: SCOPES, account })).accessToken;
    throw e;
  }
}

async function graph(path: string, init: RequestInit = {}) {
  const res = await fetch(`${GRAPH}${path}`, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${await token()}` } });
  return res;
}

async function download<T>(name: string): Promise<{ data: T; etag: string } | null> {
  const meta = await graph(`/me/drive/special/approot:/${name}`);
  if (meta.status === 404) return null;
  if (!meta.ok) throw new Error(`Graph ${meta.status}`);
  const item = await meta.json();
  const res = await fetch(item["@microsoft.graph.downloadUrl"]);
  return { data: (await res.json()) as T, etag: item.eTag as string };
}

async function upload(name: string, body: unknown, etag?: string): Promise<Response> {
  return graph(`/me/drive/special/approot:/${name}:/content`, {
    method: "PUT",
    headers: { "content-type": "application/json", ...(etag ? { "if-match": etag } : {}) },
    body: JSON.stringify(body),
  });
}

/**
 * Two-way sync: pull remote snapshot, merge (field-level LWW), push merged state guarded by ETag.
 * On 412 (someone else wrote in between) we retry once from the top.
 */
export async function syncNow(attempt = 0): Promise<{ pulled: boolean; pushed: boolean }> {
  const remote = await download<Snapshot>(BACKUP);
  if (remote) await importSnapshot(remote.data);
  const res = await upload(BACKUP, await exportSnapshot(), remote?.etag);
  if (res.status === 412 && attempt < 1) return syncNow(attempt + 1);
  if (!res.ok) throw new Error(`Graph ${res.status}`);
  const blob = await vault.exportBlob();
  if (blob && (await getKV<boolean>("settings.syncVault", true))) await upload(VAULT, blob);
  await setKV("onedrive.lastSync", Date.now());
  return { pulled: !!remote, pushed: true };
}

/** Restore the encrypted vault on a new device; the user then unlocks with the same PIN. */
export async function restoreVault(): Promise<boolean> {
  const remote = await download<Parameters<typeof vault.importBlob>[0]>(VAULT);
  if (!remote) return false;
  await vault.importBlob(remote.data);
  return true;
}

export async function saveTextFile(name: string, text: string) {
  const safe = name.replace(/[\\/:*?"<>|#%]/g, "_");
  const res = await graph(`/me/drive/special/approot:/summaries/${encodeURIComponent(safe)}.md:/content`, {
    method: "PUT", headers: { "content-type": "text/markdown" }, body: text,
  });
  if (!res.ok) throw new Error(`Graph ${res.status}`);
}
