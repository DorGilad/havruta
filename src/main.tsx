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

// An OAuth popup that just came back (Dropbox): pass the code to the opener and close.
if (!handleOAuthReturn()) {
  registerSW({ immediate: true });
  startOutbox();
  startAutoSync();
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
