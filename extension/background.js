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
 * All state lives in chrome.storage.session so the worker can be suspended mid-login.
 */
import { md5 } from "./md5.js";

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

async function findByLaunchTab(tabId) {
  const all = await store.get(null);
  return Object.values(all).find((r) => r && r.launchTabId === tabId);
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

export function parseLaunchRedirect(redirectUrl, siteUrl, passport) {
  const m = redirectUrl.match(/^moodlemobile:\/\/token=(.+)$/);
  if (!m) return null;
  const decoded = atob(decodeURIComponent(m[1]).replace(/-/g, "+").replace(/_/g, "/"));
  const [signature, token, privateToken] = decoded.split(":::");
  if (!token) throw new Error("BAD_TOKEN_FORMAT");
  // wwwroot may differ slightly from what the user typed (trailing slash, http vs https).
  const variants = new Set([siteUrl, `${siteUrl}/`, siteUrl.replace(/^https:/, "http:"), siteUrl.replace(/^http:/, "https:")]);
  const verified = [...variants].some((v) => md5(v + passport) === signature);
  return { token, privateToken: privateToken || undefined, verified };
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

async function handleRedirect(tabId, redirectUrl) {
  if (!redirectUrl?.startsWith("moodlemobile://")) return;
  const req = await findByLaunchTab(tabId);
  if (!req) return;
  if (Date.now() - req.created > TIMEOUT_MS) return finish(req, { ok: false, error: "TIMEOUT" });
  try {
    const parsed = parseLaunchRedirect(redirectUrl, req.siteUrl, req.passport);
    if (parsed) await finish(req, { ok: true, siteUrl: req.siteUrl, token: parsed.token, verified: parsed.verified });
  } catch (e) {
    await finish(req, { ok: false, error: e.message });
  }
}

// Registered at top level so the suspended worker wakes up for the redirect.
chrome.webRequest.onBeforeRedirect.addListener((d) => { if (d.tabId >= 0) void handleRedirect(d.tabId, d.redirectUrl); }, { urls: ["<all_urls>"], types: ["main_frame"] });

// Fallback: some setups surface the custom-scheme URL as a navigation of the tab.
chrome.tabs.onUpdated.addListener((tabId, info) => { if (info.url) void handleRedirect(tabId, info.url); });

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const req = await findByLaunchTab(tabId);
  if (req) await finish(req, { ok: false, error: "CANCELLED" }, { closeLaunchTab: false });
});
