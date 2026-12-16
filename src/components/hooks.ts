import { useEffect, useState, useSyncExternalStore } from "react";
import { vault } from "../crypto/vault";

export function useOnline() {
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  return online;
}

export function useUnlocked() {
  return useSyncExternalStore(vault.subscribe, vault.isUnlocked);
}

/** Tiny hash router: #/path/segments */
export function useRoute(): string[] {
  const get = () => location.hash.replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean);
  const [r, setR] = useState(get);
  useEffect(() => {
    const h = () => setR(get());
    window.addEventListener("hashchange", h);
    return () => window.removeEventListener("hashchange", h);
  }, []);
  return r;
}

export const go = (path: string) => { location.hash = `#/${path}`; };
