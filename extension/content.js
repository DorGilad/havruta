// Bridge between the Havruta web app and the extension. Runs only on Havruta pages.
(() => {
  // Injected again into already-open tabs right after install: run once per page.
  if (globalThis.__havrutaBridge) return;
  globalThis.__havrutaBridge = true;
  const version = chrome.runtime.getManifest().version;
  const announce = () => window.postMessage({ type: "havruta:extension-ready", version }, location.origin);
  document.documentElement.dataset.havrutaExtension = version;

  window.addEventListener("message", (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data;
    if (d?.type === "havruta:ping-extension") announce();
    if (d?.type === "havruta:request-token" && typeof d.siteUrl === "string" && typeof d.requestId === "string") {
      chrome.runtime.sendMessage({ type: "havruta:request-token", siteUrl: d.siteUrl, requestId: d.requestId }, (res) => {
        if (!res?.ok) window.postMessage({ type: "havruta:token-result", requestId: d.requestId, ok: false, error: res?.error ?? "EXTENSION_ERROR" }, location.origin);
      });
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "havruta:token-result") window.postMessage(msg, location.origin);
  });

  announce();
})();
