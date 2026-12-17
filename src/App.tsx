import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useCoursePrefs } from "./courses/prefs";
import { db } from "./db/db";
import { useTranslation } from "react-i18next";
import { LANGUAGES, setLanguage } from "./i18n";
import { vault } from "./crypto/vault";
import { go, useOnline, useRoute, useUnlocked } from "./components/hooks";
import { parseInvite } from "./social/groups";
import type { Group } from "./db/db";
import { LockScreen } from "./pages/LockScreen";
import { Welcome } from "./pages/Welcome";

// Pages load on demand, so the first screen downloads less.
const Dashboard = lazy(() => import("./pages/Dashboard").then((m) => ({ default: m.Dashboard })));
const Connect = lazy(() => import("./pages/Connect").then((m) => ({ default: m.Connect })));
const CoursePage = lazy(() => import("./pages/CoursePage").then((m) => ({ default: m.CoursePage })));
const GroupsPage = lazy(() => import("./pages/GroupsPage").then((m) => ({ default: m.GroupsPage })));
const CalendarPage = lazy(() => import("./pages/CalendarPage").then((m) => ({ default: m.CalendarPage })));
const GradesPage = lazy(() => import("./pages/GradesPage").then((m) => ({ default: m.GradesPage })));
const FocusPage = lazy(() => import("./pages/FocusPage").then((m) => ({ default: m.FocusPage })));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage })));
const JoinGroup = lazy(() => import("./pages/JoinGroup").then((m) => ({ default: m.JoinGroup })));
// The owner panel is its own chunk: students never download it.
const AdminPage = lazy(() => import("./pages/AdminPage").then((m) => ({ default: m.AdminPage })));
// A shared study item (#/s/...): its own chunk, opened with no PIN and no Moodle.
const GuestView = lazy(() => import("./share/GuestView"));
const ImportDialog = lazy(() => import("./share/ImportDialog"));
const AdminSetup = lazy(() => import("./pages/AdminPage").then((m) => ({ default: m.AdminSetup })));
import { AdSlot } from "./ads/AdSlot";
import { startReminders } from "./reminders";
import { AnimatedLogo } from "./components/fx";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { UpdateBanner } from "./components/UpdateBanner";
import { InstallBanner } from "./components/InstallBanner";
import { DemoBanner } from "./components/DemoBanner";
import { isDemo } from "./demo/mode";
import { AnnouncementBanner, LockNotice } from "./components/ModerationUI";
import { ADMIN_PUBKEY, ownerEnabled } from "./config/owner";
const ADMIN_PK = () => ADMIN_PUBKEY as string;
import { startAnalytics } from "./analytics";
import { Shortcuts } from "./components/Shortcuts";
const CommandPalette = lazy(() => import("./components/CommandPalette"));
const PairReceive = lazy(() => import("./components/Pairing").then((m) => ({ default: m.PairReceive })));
import { Alert } from "./components/ui";
import { capturePairLink, pendingPair } from "./moodle/pairing";
import { pendingPayload } from "./share/pending";

// A #pair= link from another device's QR code: keep it for this tab and clean the address bar.
capturePairLink();

export default function App() {
  const { t, i18n } = useTranslation();
  const unlocked = useUnlocked();
  const online = useOnline();
  const queued = useLiveQuery(() => db.outbox.count(), []) ?? 0;
  useCoursePrefs(); // keeps course names of your own and hidden courses fresh across the app
  const route = useRoute();
  // A shared item waiting to be saved ("Save to my Havruta"): offered once the app is unlocked.
  const [importing, setImporting] = useState(false);
  useEffect(() => { if (unlocked && route[0] !== "s" && pendingPayload()) setImporting(true); }, [unlocked, route[0]]); // eslint-disable-line react-hooks/exhaustive-deps
  const [invite, setInvite] = useState<Group | null>(() => parseInvite(location.hash));
  const [pair, setPair] = useState(() => pendingPair());

  useEffect(() => {
    const h = () => { const g = parseInvite(location.hash); if (g) setInvite(g); };
    window.addEventListener("hashchange", h);
    return () => window.removeEventListener("hashchange", h);
  }, []);

  // The owner's moderation list loads after the first screen, from cache, the site and the relays.
  useEffect(() => {
    if (!ownerEnabled()) return;
    const id = setTimeout(() => {
      void Promise.all([import("./social/moderation"), import("./social/nostr")]).then(async ([m, n]) => {
        const rs = await n.relays();
        await m.loadModeration({ relays: rs, query: (r) => n.getPool().querySync(r, { kinds: [m.MOD_KIND], authors: [ADMIN_PK()], "#d": [m.MOD_D] }, { maxWait: 4000 }) });
      }).catch(() => {});
    }, 1200);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => { startAnalytics(); }, []);

  // Ctrl/Cmd+K opens quick search anywhere once the vault is open.
  const [palette, setPalette] = useState(false);
  useEffect(() => {
    if (!unlocked) { setPalette(false); return; }
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [unlocked]);
  const paletteOpener = useRef<HTMLElement | null>(null);
  const openPalette = () => { paletteOpener.current = document.activeElement as HTMLElement; setPalette(true); };
  const closePalette = () => { setPalette(false); setTimeout(() => paletteOpener.current?.focus?.(), 0); };

  // Deadline reminders run while the app is open and unlocked.
  useEffect(() => (unlocked ? startReminders((k, o) => i18n.t(k, o ?? {}) as string, () => i18n.language) : undefined), [unlocked, i18n]);

  // The "Admin" menu item shows only on a device whose vault holds the owner's key (saved with
  // "remember on this device" in the panel), checked against ADMIN_PUBKEY. Nostr loads only then.
  const [ownerDevice, setOwnerDevice] = useState(false);
  useEffect(() => {
    if (!unlocked || !ownerEnabled()) { setOwnerDevice(false); return; }
    let live = true;
    void vault.get("admin-nostr-sk").then(async (hex) => {
      if (!hex) return live && setOwnerDevice(false);
      const { getPublicKey } = await import("nostr-tools");
      const bytes = Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
      if (live) setOwnerDevice(bytes.length === 32 && getPublicKey(bytes) === ADMIN_PUBKEY);
    }).catch(() => live && setOwnerDevice(false));
    return () => { live = false; };
  }, [unlocked, route[0]]);

  const nav = [
    { id: "", label: t("nav.dashboard"), icon: "🏠" },
    { id: "calendar", label: t("nav.calendar"), icon: "📅" },
    { id: "grades", label: t("nav.grades"), icon: "📊" },
    { id: "groups", label: t("nav.groups"), icon: "👥" },
    { id: "settings", label: t("nav.settings"), icon: "⚙️" },
    ...(ownerDevice ? [{ id: "admin", label: t("nav.admin"), icon: "🛡️" }] : []),
  ];
  // Small counters on the menu: deadlines in the next 24 hours, grades not seen yet.
  const badges = useLiveQuery(async () => {
    if (!unlocked) return {} as Record<string, number>;
    const { upcoming } = await import("./reminders");
    const [due, fresh] = await Promise.all([upcoming(1), db.grades.filter((g) => !!g.isNew).count()]);
    return { "": due.length, grades: fresh } as Record<string, number>;
  }, [unlocked]) ?? {};
  const badge = (id: string) => (badges[id] ? <span className="ms-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white" aria-label={t("nav.badge", { count: badges[id] })}>{badges[id] > 9 ? "9+" : badges[id]}</span> : null);
  const active = (id: string) => (route[0] ?? "") === id || (id === "" && route[0] === "course") || (id === "calendar" && route[0] === "focus");

  let page;
  // The admin key setup needs no vault and no Moodle: it only makes a key pair in this browser.
  if (route[0] === "admin" && !ownerEnabled()) page = <AdminSetup />;
  else if (route[0] === "s") page = <GuestView route={route} />;
  else if (route[0] === "about") page = <Welcome started onStart={() => go("")} />;
  else if (!unlocked) page = <>{pair && <div className="mx-auto mb-4 max-w-md"><Alert tone="info">📲 {t("pair.unlockFirst")}</Alert></div>}<LockScreen /></>;
  else if (pair) page = <PairReceive blob={pair.blob} onDone={() => setPair(null)} />;
  else if (invite) page = <JoinGroup group={invite} onDone={() => { setInvite(null); go("groups"); }} />;
  else if (route[0] === "connect") page = <Connect />;
  else if (route[0] === "course" && route[1]) page = <CoursePage courseId={decodeURIComponent(route[1])} />;
  else if (route[0] === "groups") page = <GroupsPage groupId={route[1]} />;
  else if (route[0] === "settings") page = <SettingsPage />;
  else if (route[0] === "grades") page = <GradesPage />;
  else if (route[0] === "calendar") page = <CalendarPage />;
  else if (route[0] === "focus") page = <FocusPage />;
  else if (route[0] === "admin") page = <AdminPage />;
  else page = <Dashboard />;

  return (
    <div className="min-h-dvh">
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }} className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-brand-700 focus:px-4 focus:py-2 focus:text-white">{t("a11y.skip")}</a>
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2.5 sm:gap-3">
          <a href="#/" className="group flex min-h-11 items-center gap-2 font-bold text-brand-700">
            <AnimatedLogo size={30} animate={false} className="transition group-hover:scale-110 group-hover:-rotate-6" />
            <span className="text-lg">{t("app.name")}</span>
          </a>
          {unlocked && (
            <nav className="ms-2 hidden gap-1 sm:flex" aria-label={t("nav.main")}>
              {nav.map((n) => (
                <a key={n.id} href={`#/${n.id}`} aria-current={active(n.id) ? "page" : undefined}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition ${active(n.id) ? "bg-brand-50 font-semibold text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}>
                  <span aria-hidden>{n.icon}</span>{n.label}{badge(n.id)}
                </a>
              ))}
            </nav>
          )}
          <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
            <span className={`flex items-center gap-1 text-xs ${online ? "text-emerald-700" : "text-amber-700"}`} title={online ? t("nav.online") : t("nav.offline")}>
              <span className={`h-2 w-2 rounded-full ${online ? "bg-emerald-500" : "animate-pulse bg-amber-500"}`} />
              <span className={online ? "hidden sm:inline" : ""}>{online ? t("nav.online") : t("nav.offline")}</span>
            </span>
            {unlocked && queued > 0 && (
              <a href="#/settings" onClick={() => sessionStorage.setItem("havruta.scrollTo", "set-outbox")} className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900" title={t("outbox.title")}>
                📤 {queued}
              </a>
            )}
            {unlocked && (
              <button onClick={openPalette} className="flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2 text-sm text-slate-500 transition hover:bg-slate-100" title={t("palette.open")} aria-label={t("palette.open")}>
                <span aria-hidden>🔎</span><kbd className="hidden rounded bg-slate-100 px-1 text-[10px] lg:inline">{/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"}</kbd>
              </button>
            )}
            <select aria-label={t("settings.language")} value={i18n.language} onChange={(e) => void setLanguage(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-xs sm:px-2 sm:text-sm">
              {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </select>
            {unlocked && !isDemo() && (
              <button onClick={() => vault.lock()} className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-slate-600 transition hover:bg-slate-100" title={t("nav.lockHint")}>
                <span aria-hidden>🚪</span><span className="hidden sm:inline">{t("nav.lock")}</span><span className="sr-only sm:hidden">{t("nav.lock")}</span>
              </button>
            )}
          </div>
        </div>
      </header>
      <DemoBanner />
      {palette && <Suspense fallback={null}><CommandPalette onClose={closePalette} /></Suspense>}
      {importing && unlocked && <Suspense fallback={null}><ImportDialog onDone={() => setImporting(false)} /></Suspense>}
      {unlocked && <Shortcuts />}
      {unlocked && <div className="pt-4"><InstallBanner /></div>}
      <UpdateBanner />
      {unlocked && <AnnouncementBanner />}
      {unlocked && <LockNotice />}
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 outline-none">
        <ErrorBoundary resetKey={route.join("/")}>
          <Suspense fallback={<PageSkeleton />}>
            <div key={route.join("/")} className="animate-fade-up [animation-duration:.35s]">{page}</div>
          </Suspense>
        </ErrorBoundary>
      </main>
      {unlocked && (
        <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md sm:hidden" aria-label={t("nav.main")}>
          <div className="mx-auto flex max-w-md justify-around">
            {nav.map((n) => (
              <a key={n.id} href={`#/${n.id}`} aria-current={active(n.id) ? "page" : undefined}
                className={`relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] transition ${active(n.id) ? "font-semibold text-brand-700" : "text-slate-500"}`}>
                {active(n.id) && <span className="absolute top-0 h-0.5 w-10 rounded-full bg-brand-700" aria-hidden />}
                <span className={`relative text-xl transition ${active(n.id) ? "scale-110" : "grayscale-[60%]"}`}><span aria-hidden>{n.icon}</span>
                  {badges[n.id] ? <span className="absolute -end-2.5 -top-1">{badge(n.id)}</span> : null}</span>
                {n.label}
              </a>
            ))}
          </div>
        </nav>
      )}
      <footer className={`mx-auto max-w-6xl space-y-4 px-4 ${unlocked ? "pb-24 sm:pb-8" : "pb-8"}`}>
        {unlocked && <AdSlot variant="banner" context="general" seed={new Date().getDate()} />}
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-slate-200 pt-4 text-xs text-slate-500">
          <a href="#/about" className="hover:underline">{t("footer.about")}</a>
          <a href={`./privacy.html${i18n.language === "en" ? "#en" : ""}`} className="hover:underline">{t("footer.privacy")}</a>
          <a href={`./terms.html${i18n.language === "en" ? "#en" : ""}`} className="hover:underline">{t("footer.terms")}</a>
          <a href="https://github.com/havruta-app/havruta-app.github.io" target="_blank" rel="noopener noreferrer" className="hover:underline">{t("footer.source")}</a>
          <span>{t("footer.disclaimer")}</span>
        </div>
      </footer>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-hidden>
      <div className="h-7 w-48 rounded-lg bg-slate-200" />
      <div className="grid gap-3 sm:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-24 rounded-2xl bg-slate-200/70" />)}</div>
    </div>
  );
}
