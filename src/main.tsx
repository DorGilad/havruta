import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import "./index.css";
import i18n from "i18next";
import { i18nReady, setLanguage } from "./i18n";
import { vault } from "./crypto/vault";
import { linkTabs } from "./sync/tabs";
import App from "./App";
import { startOutbox } from "./sync/outbox";
import { handleOAuthReturn } from "./cloud/pkce";
import { isMsalReturn } from "./cloud/msalReturn";
import { captureConsole } from "./diag/debugLog";
import { watchLook } from "./theme";
import { isDemo } from "./demo/mode";

captureConsole();
watchLook();

// An OAuth popup that just came back: hand the result to the main window and close.
if (isMsalReturn()) {
  import("@azure/msal-browser/redirect-bridge").then((m) => m.broadcastResponseToMainFrame()).catch((e) => console.error(e));
} else if (!handleOAuthReturn()) {
  registerSW({ immediate: true });
  startOutbox();
  // Several open tabs act as one: lock together, switch language together.
  void i18nReady.then(() => linkTabs({
    isUnlocked: vault.isUnlocked, subscribeVault: vault.subscribe, lockVault: vault.lock,
    currentLang: () => i18n.language, onLangChange: (fn) => i18n.on("languageChanged", fn), setLang: setLanguage,
  }));
  void import("./cloud").then((m) => m.startAutoSync());
  // Demo mode opens its own vault and sample data before the first screen.
  const demoReady = isDemo() ? i18nReady.then(() => import("./demo/seed")).then((m) => m.startDemo(localStorage.getItem("havruta.lang") ?? "he")).catch((e) => console.error("demo", e)) : Promise.resolve();
  void Promise.all([i18nReady, demoReady]).then(() => createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ));
}
