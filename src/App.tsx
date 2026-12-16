import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LANGUAGES } from "./i18n";
import { vault } from "./crypto/vault";
import { go, useOnline, useRoute, useUnlocked } from "./components/hooks";
import { parseInvite } from "./social/groups";
import type { Group } from "./db/db";
import { LockScreen } from "./pages/LockScreen";
import { Dashboard } from "./pages/Dashboard";
import { Connect } from "./pages/Connect";
import { CoursePage } from "./pages/CoursePage";
import { GroupsPage } from "./pages/GroupsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { JoinGroup } from "./pages/JoinGroup";
import { AdSlot } from "./ads/AdSlot";

export default function App() {
  const { t, i18n } = useTranslation();
  const unlocked = useUnlocked();
  const online = useOnline();
  const route = useRoute();
  const [invite, setInvite] = useState<Group | null>(() => parseInvite(location.hash));

  useEffect(() => {
    const h = () => { const g = parseInvite(location.hash); if (g) setInvite(g); };
    window.addEventListener("hashchange", h);
    return () => window.removeEventListener("hashchange", h);
  }, []);

  const nav = [
    { id: "", label: t("nav.dashboard") },
    { id: "groups", label: t("nav.groups") },
    { id: "settings", label: t("nav.settings") },
  ];

  let page;
  if (!unlocked) page = <LockScreen />;
  else if (invite) page = <JoinGroup group={invite} onDone={() => { setInvite(null); go("groups"); }} />;
  else if (route[0] === "connect") page = <Connect />;
  else if (route[0] === "course" && route[1]) page = <CoursePage courseId={decodeURIComponent(route[1])} />;
  else if (route[0] === "groups") page = <GroupsPage groupId={route[1]} />;
  else if (route[0] === "settings") page = <SettingsPage />;
  else page = <Dashboard />;

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <a href="#/" className="flex items-center gap-2 font-bold text-brand-700">
            <img src="./favicon.svg" alt="" className="h-7 w-7" />
            <span>{t("app.name")}</span>
          </a>
          {unlocked && (
            <nav className="flex gap-1">
              {nav.map((n) => (
                <a key={n.id} href={`#/${n.id}`} className={`rounded-md px-2.5 py-1.5 text-sm ${(route[0] ?? "") === n.id || (n.id === "" && route[0] === "course") ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-100"}`}>{n.label}</a>
              ))}
            </nav>
          )}
          <div className="ms-auto flex items-center gap-2">
            <span className={`hidden items-center gap-1 text-xs sm:flex ${online ? "text-emerald-700" : "text-amber-700"}`}>
              <span className={`h-2 w-2 rounded-full ${online ? "bg-emerald-500" : "bg-amber-500"}`} />
              {online ? t("nav.online") : t("nav.offline")}
            </span>
            <select aria-label={t("settings.language")} value={i18n.language} onChange={(e) => i18n.changeLanguage(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm">
              {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </select>
            {unlocked && <button onClick={() => vault.lock()} className="rounded-md px-2 py-1 text-sm text-slate-600 hover:bg-slate-100">{t("nav.lock")}</button>}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{page}</main>
      {unlocked && (
        <footer className="mx-auto max-w-6xl px-4 pb-8">
          <AdSlot variant="banner" context="general" seed={new Date().getDate()} />
        </footer>
      )}
    </div>
  );
}
