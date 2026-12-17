/**
 * The app's navigation.
 * - Desktop: a sidebar on the start edge (right in Hebrew), collapsible to an icon rail.
 * - Phone: a bottom bar with the four main places and "More", which opens a drawer with the rest.
 * The focus timer shows a small live countdown next to its item while a session runs.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { LANGUAGES, setLanguage } from "../i18n";
import { getTheme, setTheme, type ThemeChoice } from "../theme";
import { mmss, useFocusRun } from "../planner/focusRun";
import { AnimatedLogo } from "./fx";
import { useFocusTrap } from "./useFocusTrap";

export interface NavItem { id: string; label: string; icon: string; group: "main" | "tools" | "end" }

const COLLAPSE_KEY = "havruta.sidebar.collapsed";
const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

/** The live countdown pill, e.g. ⏱ 18:42 (green during a break). */
export function FocusPill({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const { run, left } = useFocusRun();
  if (!run) return null;
  return (
    <span dir="ltr" title={t(`focus.phase.${run.phase}`)}
      className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${run.phase === "rest" ? "bg-emerald-50 text-emerald-700" : "bg-brand-50 text-brand-700"} ${run.endsAt ? "" : "opacity-60"}`}>
      {!compact && <span aria-hidden>{run.endsAt ? "⏱" : "⏸"}</span>}{mmss(left)}
    </span>
  );
}

function RailDot() {
  const { run } = useFocusRun();
  return run ? <span className={`absolute end-1.5 top-1.5 h-2.5 w-2.5 rounded-full ${run.phase === "rest" ? "bg-emerald-500" : "bg-brand-600"} ${run.endsAt ? "animate-pulse" : ""}`} aria-hidden /> : null;
}

function ThemeSwitch({ rail }: { rail?: boolean }) {
  const { t } = useTranslation();
  const [v, setV] = useState<ThemeChoice>(getTheme);
  const opts: { v: ThemeChoice; icon: string }[] = [{ v: "light", icon: "☀️" }, { v: "dark", icon: "🌙" }, { v: "system", icon: "💻" }];
  if (rail) {
    const next = opts[(opts.findIndex((o) => o.v === v) + 1) % opts.length];
    return <button type="button" onClick={() => { setTheme(next.v); setV(next.v); }} title={`${t("look.theme")}: ${t(`look.${v}`)}`} aria-label={`${t("look.theme")}: ${t(`look.${v}`)}`}
      className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-slate-100">{opts.find((o) => o.v === v)?.icon}</button>;
  }
  return (
    <div role="radiogroup" aria-label={t("look.theme")} className="flex rounded-lg bg-slate-100 p-0.5">
      {opts.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={v === o.v} title={t(`look.${o.v}`)} aria-label={t(`look.${o.v}`)}
          onClick={() => { setTheme(o.v); setV(o.v); }}
          className={`flex h-8 flex-1 items-center justify-center rounded-md text-sm transition ${v === o.v ? "bg-white shadow-sm" : "opacity-70 hover:opacity-100"}`}>{o.icon}</button>
      ))}
    </div>
  );
}

function LangSelect({ className = "" }: { className?: string }) {
  const { t, i18n } = useTranslation();
  return (
    <select aria-label={t("settings.language")} value={i18n.language} onChange={(e) => void setLanguage(e.target.value)}
      className={`min-h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm ${className}`}>
      {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
    </select>
  );
}

interface Props {
  items: NavItem[];
  active: (id: string) => boolean;
  badge: (id: string) => ReactNode;
  onSearch: () => void;
  onLogout?: () => void;
  status: ReactNode;
}

export function Sidebar({ items, active, badge, onSearch, onLogout, status }: Props) {
  const { t } = useTranslation();
  const [rail, setRail] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "1");
  const toggle = () => { const r = !rail; setRail(r); localStorage.setItem(COLLAPSE_KEY, r ? "1" : "0"); };
  const link = (n: NavItem) => (
    <a key={n.id} href={`#/${n.id}`} aria-current={active(n.id) ? "page" : undefined} title={rail ? n.label : undefined}
      className={`relative flex min-h-10 items-center gap-3 rounded-lg px-2.5 text-sm transition ${active(n.id) ? "bg-brand-50 font-semibold text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"} ${rail ? "justify-center" : ""}`}>
      {active(n.id) && <span className="absolute inset-y-2 start-0 w-0.5 rounded-full bg-brand-600" aria-hidden />}
      <span aria-hidden className="text-base">{n.icon}</span>
      {rail ? <span className="sr-only">{n.label}</span> : <span className="min-w-0 flex-1 truncate">{n.label}</span>}
      {n.id === "focus" ? (rail ? <RailDot /> : <FocusPill />) : rail ? (badge(n.id) ? <span className="absolute end-1 top-1">{badge(n.id)}</span> : null) : badge(n.id)}
    </a>
  );
  return (
    <aside className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-e border-slate-200/80 bg-white/70 backdrop-blur-md transition-[width] duration-200 md:flex ${rail ? "w-[68px]" : "w-60"}`}>
      <div className={`flex items-center gap-2 px-3 pb-2 pt-3 ${rail ? "flex-col" : ""}`}>
        <a href="#/" className="group flex min-h-10 min-w-0 flex-1 items-center gap-2 font-bold text-brand-700">
          <AnimatedLogo size={30} animate={false} className="shrink-0 transition group-hover:scale-110 group-hover:-rotate-6" />
          {!rail && <span className="truncate text-lg">{t("app.name")}</span>}
        </a>
        <button type="button" onClick={toggle} aria-label={rail ? t("nav.expand") : t("nav.collapse")} title={rail ? t("nav.expand") : t("nav.collapse")}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">
          <span aria-hidden className={`inline-block transition ${rail ? "ltr:rotate-180" : "rtl:rotate-180"}`}>«</span>
        </button>
      </div>
      <div className="px-3 pb-2">
        <button type="button" onClick={onSearch} title={t("palette.open")} aria-label={t("palette.open")}
          className={`flex min-h-9 w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-500 transition hover:border-slate-300 ${rail ? "justify-center" : ""}`}>
          <span aria-hidden>🔎</span>
          {!rail && <><span className="flex-1 text-start">{t("nav.search")}</span><kbd className="rounded bg-slate-100 px-1 text-[10px]">{isMac() ? "⌘K" : "Ctrl K"}</kbd></>}
        </button>
      </div>
      <nav aria-label={t("nav.main")} className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 py-1">
        {items.filter((n) => n.group === "main").map(link)}
        <div className="px-2.5 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{rail ? <span className="block border-t border-slate-200" aria-hidden /> : t("nav.tools")}</div>
        {items.filter((n) => n.group === "tools").map(link)}
      </nav>
      <div className="space-y-2 border-t border-slate-200/80 px-3 py-3">
        {!rail && <div className="flex items-center justify-between gap-2 text-xs">{status}</div>}
        {rail ? <ThemeSwitch rail /> : <ThemeSwitch />}
        {!rail && <LangSelect className="w-full" />}
        {items.filter((n) => n.group === "end").map(link)}
        {onLogout && (
          <button type="button" onClick={onLogout} title={t("nav.lockHint")}
            className={`flex min-h-10 w-full items-center gap-3 rounded-lg px-2.5 text-sm text-slate-600 transition hover:bg-slate-100 ${rail ? "justify-center" : ""}`}>
            <span aria-hidden>🚪</span>{rail ? <span className="sr-only">{t("nav.lock")}</span> : t("nav.lock")}
          </button>
        )}
      </div>
    </aside>
  );
}

/** Phone: four main places and "More". */
export function BottomNav({ items, active, badge, onSearch, onLogout, status }: Props) {
  const { t } = useTranslation();
  const [more, setMore] = useState(false);
  const first = ["", "courses", "calendar", "grades"];
  const main = first.map((id) => items.find((n) => n.id === id)).filter(Boolean) as NavItem[];
  const rest = items.filter((n) => !first.includes(n.id));
  const moreActive = rest.some((n) => active(n.id));
  const { run } = useFocusRun();
  const tab = "relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] transition";
  return (
    <>
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden print:hidden" aria-label={t("nav.main")}>
        <div className="mx-auto flex max-w-md justify-around">
          {main.map((n) => (
            <a key={n.id} href={`#/${n.id}`} aria-current={active(n.id) ? "page" : undefined} className={`${tab} ${active(n.id) ? "font-semibold text-brand-700" : "text-slate-500"}`}>
              {active(n.id) && <span className="absolute top-0 h-0.5 w-10 rounded-full bg-brand-700" aria-hidden />}
              <span className={`relative text-xl transition ${active(n.id) ? "scale-110" : "grayscale-[60%]"}`}><span aria-hidden>{n.icon}</span>
                {badge(n.id) ? <span className="absolute -end-2.5 -top-1">{badge(n.id)}</span> : null}</span>
              {n.label}
            </a>
          ))}
          <button type="button" onClick={() => setMore(true)} aria-expanded={more} aria-haspopup="dialog" className={`${tab} ${moreActive ? "font-semibold text-brand-700" : "text-slate-500"}`}>
            {moreActive && <span className="absolute top-0 h-0.5 w-10 rounded-full bg-brand-700" aria-hidden />}
            <span className="relative text-xl" aria-hidden>☰{run && <span className="absolute -end-3 -top-1 h-2.5 w-2.5 animate-pulse rounded-full bg-brand-600" />}</span>
            {t("nav.more")}
          </button>
        </div>
      </nav>
      {more && <MoreDrawer items={rest} active={active} badge={badge} onSearch={onSearch} onLogout={onLogout} status={status} onClose={() => setMore(false)} />}
    </>
  );
}

function MoreDrawer({ items, active, badge, onSearch, onLogout, status, onClose }: Props & { onClose: () => void }) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, true, onClose);
  useEffect(() => {
    const close = () => onClose();
    window.addEventListener("hashchange", close);
    return () => window.removeEventListener("hashchange", close);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end bg-slate-900/40 md:hidden" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={t("nav.more")} tabIndex={-1}
        className="max-h-[85dvh] w-full animate-fade-up space-y-3 overflow-y-auto rounded-t-3xl bg-white p-4 shadow-xl [animation-duration:.2s]" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
        <div className="mx-auto h-1 w-10 rounded-full bg-slate-300" aria-hidden />
        <button type="button" onClick={() => { onClose(); onSearch(); }} className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm text-slate-500">🔎 {t("nav.search")}</button>
        <div className="grid grid-cols-3 gap-2">
          {items.map((n) => (
            <a key={n.id} href={`#/${n.id}`} aria-current={active(n.id) ? "page" : undefined}
              className={`relative flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl p-2 text-center text-xs transition ${active(n.id) ? "bg-brand-50 font-semibold text-brand-700 ring-1 ring-brand-200" : "bg-slate-50 text-slate-700 hover:bg-slate-100"}`}>
              <span className="text-2xl" aria-hidden>{n.icon}</span>{n.label}
              {n.id === "focus" ? <FocusPill compact /> : badge(n.id) ? <span className="absolute end-2 top-2">{badge(n.id)}</span> : null}
            </a>
          ))}
        </div>
        <div className="flex items-center gap-2"><div className="flex-1"><ThemeSwitch /></div><LangSelect /></div>
        <div className="flex items-center justify-between gap-2 text-xs">{status}</div>
        {onLogout && <button type="button" onClick={() => { onClose(); onLogout(); }} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-100 text-sm text-slate-700">🚪 {t("nav.lock")}</button>}
      </div>
    </div>,
    document.body,
  );
}

export { LangSelect };
