/**
 * Havruta Moodle connector (MV3 service worker).
 *
 * Flow:
 *  1. The Havruta page asks (via content.js) for a token for siteUrl.
 *  2. We open connect.html, where the user sees the site and clicks Allow
 *     (a real user gesture, so we can request host permission for just that site).
 *  3. That tab navigates to Moodle's own mobile launch page
 *     (/admin/tool/mobile/launch.php). If needed, the user logs in there, SSO included.
 *  4. Moodle redirects to moodlemobile://token=BASE64(md5(wwwroot+passport):::TOKEN[:::PRIVATE]).
 *     We read that redirect with webRequest, verify the signature, and send the token
 *     only to the Havruta tab that asked. Nothing is stored or sent anywhere else.
 *
 * Moodle hands the token over in one of two ways (admin/tool/mobile/launch.php):
 *  - an HTTP redirect to <scheme>://token=… (most browsers), caught with webRequest;
 *  - an HTML page with <a id="launchapp" href="<scheme>://token=…"> clicked by script
 *    (after a "confirmed" SSO login, or for iOS user agents), read from the page with scripting.
 * The login may also end in another tab (some identity providers open one): any tab whose token
 * is signed with a pending request's one-time passport is accepted.
 *
 * All state lives in chrome.storage.session so the worker can be suspended mid-login (2FA can take minutes).
 */
import { decodeTokenUrl, signedFor } from "./token.js";
export { parseLaunchRedirect, siteVariants } from "./token.js";

const APP_ORIGINS = ["https://havruta-app.github.io"];
const isLocal = (u) => ["localhost", "127.0.0.1"].includes(u.hostname);
const TIMEOUT_MS = 10 * 60 * 1000;

function appAllowed(senderUrl) {
  try {
    const u = new URL(senderUrl);
    if (isLocal(u)) return true;
    // The organization site serves only Havruta, at the root: the origin alone identifies it.
    return APP_ORIGINS.includes(u.origin);
  } catch {
    return false;
  }
}

export function normaliseSite(siteUrl) {
  const u = new URL(siteUrl);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && isLocal(u))) throw new Error("HTTPS_REQUIRED");
  return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
}

const store = chrome.storage.session;
const getReq = async (id) => (await store.get(`req:${id}`))[`req:${id}`];
const setReq = (req) => store.set({ [`req:${req.id}`]: req });
const delReq = (id) => store.remove(`req:${id}`);

async function pending() {
  const all = await store.get(null);
  return Object.values(all).filter((r) => r && r.id && r.siteUrl);
}

async function findByLaunchTab(tabId) {
  return (await pending()).find((r) => r.launchTabId === tabId);
}

async function reply(req, payload) {
  try {
    await chrome.tabs.sendMessage(req.replyTabId, { type: "havruta:token-result", requestId: req.requestId, ...payload });
  } catch (e) {
    console.warn("Havruta tab is gone", e);
  }
}

async function finish(req, payload, { closeLaunchTab = true } = {}) {
  await delReq(req.id);
  await reply(req, payload);
  if (closeLaunchTab && req.launchTabId) chrome.tabs.remove(req.launchTabId).catch(() => {});
  chrome.tabs.update(req.replyTabId, { active: true }).catch(() => {});
}

/** Save which tab is doing the login *before* navigating, so a fast redirect can't be missed. */
async function startLaunch(req, tabId) {
  req.passport = String(crypto.getRandomValues(new Uint32Array(1))[0]);
  req.launchTabId = tabId;
  await setReq(req);
  const url = `${req.siteUrl}/admin/tool/mobile/launch.php?service=moodle_mobile_app&passport=${req.passport}&urlscheme=moodlemobile`;
  await chrome.tabs.update(tabId, { url });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg?.type === "havruta:request-token") {
      if (!sender.tab || !appAllowed(sender.url)) return sendResponse({ ok: false, error: "NOT_ALLOWED" });
      let siteUrl;
      try { siteUrl = normaliseSite(msg.siteUrl); } catch (e) { return sendResponse({ ok: false, error: e.message }); }
      for (const old of await pending()) if (Date.now() - old.created > TIMEOUT_MS) await delReq(old.id);
      const id = crypto.randomUUID();
      const req = { id, siteUrl, requestId: msg.requestId, replyTabId: sender.tab.id, created: Date.now() };
      await setReq(req);
      // Already approved this Moodle site before: skip the approval page and go straight to Moodle.
      if (await chrome.permissions.contains({ origins: [`${new URL(siteUrl).origin}/*`] })) {
        const tab = await chrome.tabs.create({ url: "about:blank", openerTabId: sender.tab.id });
        await startLaunch(req, tab.id);
      } else {
        await chrome.tabs.create({ url: chrome.runtime.getURL(`connect.html?id=${id}`), openerTabId: sender.tab.id });
      }
      return sendResponse({ ok: true });
    }

    if (msg?.type === "havruta:get-request") {
      const req = await getReq(msg.id);
      return sendResponse(req ? { ok: true, siteUrl: req.siteUrl } : { ok: false });
    }

    if (msg?.type === "havruta:launch") {
      const req = await getReq(msg.id);
      if (!req || !sender.tab) return sendResponse({ ok: false, error: "EXPIRED" });
      await startLaunch(req, sender.tab.id);
      return sendResponse({ ok: true });
    }

    if (msg?.type === "havruta:cancel") {
      const req = await getReq(msg.id);
      if (req) await finish(req, { ok: false, error: "CANCELLED" }, { closeLaunchTab: false });
      if (sender.tab) chrome.tabs.remove(sender.tab.id).catch(() => {});
      return sendResponse({ ok: true });
    }
  })();
  return true; // async sendResponse
});

async function handleTokenUrl(tabId, url) {
  let d;
  try { d = decodeTokenUrl(url); } catch (e) {
    const req = await findByLaunchTab(tabId);
    if (req) await finish(req, { ok: false, error: e.message });
    return;
  }
  if (!d) return;
  const reqs = await pending();
  // Prefer the request whose one-time passport signed this token, whatever tab the login ended in.
  let req = reqs.find((r) => signedFor(d.signature, r.siteUrl, r.passport));
  const verified = !!req;
  req ??= reqs.find((r) => r.launchTabId === tabId);
  if (!req) return;
  if (Date.now() - req.created > TIMEOUT_MS) return finish(req, { ok: false, error: "TIMEOUT" });
  if (req.launchTabId !== tabId) chrome.tabs.remove(tabId).catch(() => {});
  await finish(req, { ok: true, siteUrl: req.siteUrl, token: d.token, verified });
}

const isLaunchPage = (url) => { try { return new URL(url).pathname.endsWith("/admin/tool/mobile/launch.php"); } catch { return false; } };

/** Read the token link from Moodle's launch page, for logins that end with a page instead of a redirect. */
async function readLaunchPage(tabId) {
  if (!(await pending()).length) return;
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const a = document.getElementById("launchapp") || document.querySelector('a[href*="://token="]');
        return a ? a.getAttribute("href") : null;
      },
    });
    if (res?.result) await handleTokenUrl(tabId, res.result);
  } catch {
    // No permission for this host (not a Moodle site we were allowed on): ignore.
  }
}

// Registered at top level so the suspended worker wakes up for the redirect.
chrome.webRequest.onBeforeRedirect.addListener((d) => { if (d.tabId >= 0) void handleTokenUrl(d.tabId, d.redirectUrl); }, { urls: ["<all_urls>"], types: ["main_frame"] });

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  // Some setups surface the custom-scheme URL as a navigation of the tab.
  if (info.url) void handleTokenUrl(tabId, info.url);
  if (info.status === "complete" && tab?.url && isLaunchPage(tab.url)) void readLaunchPage(tabId);
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const req = await findByLaunchTab(tabId);
  if (req) await finish(req, { ok: false, error: "CANCELLED" }, { closeLaunchTab: false });
});

// Right after install or update, reach Havruta tabs that are already open, so the page sees the
// extension without a reload (content scripts otherwise start only on the next page load).
chrome.runtime.onInstalled.addListener(async () => {
  const matches = chrome.runtime.getManifest().content_scripts?.[0]?.matches ?? [];
  const tabs = await chrome.tabs.query({ url: matches }).catch(() => []);
  for (const tab of tabs) {
    if (tab.id != null) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] }).catch(() => {});
  }
});
