import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import "./index.css";
import "./i18n";
import App from "./App";
import { startOutbox } from "./sync/outbox";
import "./social/nostr"; // registers the outbox handler

registerSW({ immediate: true });
startOutbox();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
