import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import "./index.css";
import "./i18n";
import App from "./App";
import { startOutbox } from "./sync/outbox";
import "./social/nostr"; // registers the outbox handler
import { handleOAuthReturn } from "./cloud/pkce";
import { startAutoSync } from "./cloud";
import { isMsalReturn } from "./cloud/msalReturn";
import { captureConsole } from "./diag/debugLog";

captureConsole();

// An OAuth popup that just came back: hand the result to the main window and close.
if (isMsalReturn()) {
  import("@azure/msal-browser/redirect-bridge").then((m) => m.broadcastResponseToMainFrame()).catch((e) => console.error(e));
} else if (!handleOAuthReturn()) {
  registerSW({ immediate: true });
  startOutbox();
  startAutoSync();
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
