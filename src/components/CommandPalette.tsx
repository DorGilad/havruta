import { courseName } from "../courses/prefs";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFocusTrap } from "./useFocusTrap";
import { useTranslation } from "react-i18next";
import { db } from "../db/db";
import { vault } from "../crypto/vault";
import { LANGUAGES, setLanguage } from "../i18n";
import { resolvedDark, setTheme } from "../theme";
import { go } from "./hooks";
import { isDemo } from "../demo/mode";
import { rank, type Searchable } from "../search/fuzzy";

interface Item extends Searchable { icon: string; kind: string; run: () => void }

const RECENT_KEY = "havruta.palette.recent";
const recent = (): string[] => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]").filter((x: unknown) => typeof x === "string"); } catch { return []; } };
const remember = (id: string) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...recent().filter((x) => x !== id)].slice(0, 6))); } catch { /* private mode */ } };

const openHash = (h: string) => { location.hash = h; };
const toSetting = (id: string) => {
  go("settings");
  setTimeout(() => document.getElementById(`set-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 350);
};

/** Ctrl/Cmd+K search over everything on this device: courses, assignments, deadlines, groups,
 *  study files, flashcard decks, settings and quick actions. Nothing leaves the browser. */
export default function CommandPalette({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [data, setData] = useState<Item[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, true);

  useEffect(() => {
    input.current?.focus();
    let live = true;
    void (async () => {
      const [courses, assigns, deadlines, groups, docs, cards, notes] = await Promise.all([
        db.courses.toArray(), db.assignments.toArray(), db.deadlines.toArray(), db.groups.toArray(),
        db.studyDocs.toArray(), db.flashcards.toArray(), db.notes.filter((n) => !n.deleted).toArray(),
      ]);
      const cname = new Map(courses.map((c) => [c.id, courseName(c)]));
      const course = (id: string, tab?: string) => () => openHash(`#/course/${encodeURIComponent(id)}${tab ? `?tab=${tab}` : ""}`);
      const deckCount = new Map<string, number>();
      for (const c of cards) deckCount.set(c.courseId, (deckCount.get(c.courseId) ?? 0) + 1);
      const items: Item[] = [
        ...courses.map((c) => ({ id: `c:${c.id}`, icon: "📚", kind: t("palette.kind.course"), title: courseName(c), extra: `${c.shortname} ${c.fullname}`, run: course(c.id) })),
        ...assigns.map((a) => ({ id: `a:${a.id}`, icon: "📝", kind: t("palette.kind.assignment"), title: a.name, extra: cname.get(a.courseId) ?? "", run: course(a.courseId, "assignments") })),
        ...deadlines.filter((d) => d.due * 1000 > Date.now() - 86400e3 * 7).map((d) => ({ id: `d:${d.id}`, icon: "⏰", kind: t("palette.kind.deadline"), title: d.name, extra: cname.get(d.courseId) ?? "", run: () => go("calendar") })),
        ...groups.map((g) => ({ id: `g:${g.id}`, icon: "👥", kind: t("palette.kind.group"), title: g.name, run: () => openHash(`#/groups/${g.id}`) })),
        ...docs.map((d) => ({ id: `f:${d.id}`, icon: "📄", kind: t("palette.kind.file"), title: d.title, extra: cname.get(d.courseId) ?? "", run: course(d.courseId, "study") })),
        ...notes.map((n) => ({ id: `n:${n.id}`, icon: "📓", kind: t("palette.kind.note"), title: n.title, extra: `${cname.get(n.courseId) ?? ""} ${n.unit ?? ""} ${n.tags.join(" ")}`.trim(), run: () => openHash(`#/course/${encodeURIComponent(n.courseId)}?tab=notes&note=${n.id}`) })),
        ...[...deckCount].map(([cid, n]) => ({ id: `k:${cid}`, icon: "🃏", kind: t("palette.kind.cards", { count: n }), title: `${t("palette.cards")} · ${cname.get(cid) ?? ""}`, run: course(cid, "study") })),
        ...(["", "calendar", "grades", "groups", "settings"] as const).map((p) => ({
          id: `p:${p}`, icon: { "": "🏠", calendar: "📅", grades: "📊", groups: "👥", settings: "⚙️" }[p], kind: t("palette.kind.page"),
          title: t(`nav.${p || "dashboard"}`), run: () => go(p),
        })),
        ...(["profile", "reminders", "cloud", "ai", "checks", "advanced", "data"] as const).map((s) => ({
          id: `s:${s}`, icon: "⚙️", kind: t("palette.kind.setting"), title: `${t("nav.settings")} · ${t(`settings.sections.${s}`)}`, run: () => toSetting(s),
        })),
        { id: "x:focus", icon: "⏱️", kind: t("palette.kind.action"), title: t("focus.title"), extra: "pomodoro timer פומודורו טיימר", run: () => go("focus") },
        { id: "x:recordings", icon: "🎥", kind: t("palette.kind.action"), title: t("rechub.title"), extra: "panopto video הקלטות וידאו פנופטו", run: () => go("recordings") },
        { id: "x:courses", icon: "📚", kind: t("palette.kind.action"), title: t("nav.courses"), extra: "courses קורסים", run: () => go("courses") },
        { id: "x:cards", icon: "🃏", kind: t("palette.kind.action"), title: t("nav.cards"), extra: "flashcards anki כרטיסיות", run: () => go("cards") },
        { id: "x:notes", icon: "📓", kind: t("palette.kind.action"), title: t("nav.notes"), extra: "notebook notes מחברת פתקים", run: () => go("notes") },
        { id: "x:planner", icon: "🗓️", kind: t("palette.kind.action"), title: t("planner.view.planner"), extra: "plan schedule תכנון לוז", run: () => openHash("#/calendar?view=planner") },
        { id: "x:connect", icon: "🏛️", kind: t("palette.kind.action"), title: t("palette.act.connect"), run: () => go("connect") },
        { id: "x:theme", icon: "🌓", kind: t("palette.kind.action"), title: t(resolvedDark() ? "palette.act.light" : "palette.act.dark"), extra: "theme dark light ערכת", run: () => setTheme(resolvedDark() ? "light" : "dark") },
        ...LANGUAGES.filter((l) => l.code !== i18n.language).map((l) => ({ id: `x:lang:${l.code}`, icon: "🌐", kind: t("palette.kind.action"), title: `${t("settings.language")}: ${l.label}`, extra: "language שפה", run: () => void setLanguage(l.code) })),
        ...(isDemo() ? [] : [{ id: "x:lock", icon: "🚪", kind: t("palette.kind.action"), title: t("nav.lock"), extra: "lock logout sign out vault כספת נעילה יציאה", run: () => vault.lock() }]),
      ];
      if (live) setData(items);
    })();
    return () => { live = false; };
  }, [t, i18n.language]);

  const shown = useMemo(() => {
    if (q.trim()) return rank(q, data, 40);
    const r = recent();
    const byId = new Map(data.map((d) => [d.id, d]));
    const rec = r.map((id) => byId.get(id)).filter(Boolean) as Item[];
    return [...rec, ...data.filter((d) => d.id.startsWith("p:") || d.id.startsWith("c:")).filter((d) => !r.includes(d.id))].slice(0, 20);
  }, [q, data]);
  const recentCount = q.trim() ? 0 : recent().filter((id) => data.some((d) => d.id === id)).length;

  useEffect(() => setSel(0), [q]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" }); }, [sel]);

  const choose = (it?: Item) => { if (!it) return; remember(it.id); onClose(); it.run(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(shown.length - 1, s + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); choose(shown[sel]); }
    else if (e.key === "Escape") { e.preventDefault(); onClose(); }
    else if (e.key === "Tab") e.preventDefault(); // focus stays in the dialog
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 p-4 pt-[12vh] backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={t("palette.title")} className="w-full max-w-xl animate-pop overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200 [animation-duration:.2s]" onKeyDown={onKey}>
        <div className="flex items-center gap-2 border-b border-slate-100 px-4">
          <span aria-hidden className="text-slate-400">🔎</span>
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("palette.placeholder")}
            role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={shown[sel] ? `pal-${sel}` : undefined} aria-autocomplete="list"
            className="min-h-12 flex-1 bg-transparent py-3 text-base outline-none placeholder:text-slate-400" />
          <kbd className="hidden rounded border border-slate-200 px-1.5 text-[10px] text-slate-500 sm:inline">Esc</kbd>
        </div>
        <ul id="palette-list" ref={list} role="listbox" className="max-h-[55vh] overflow-y-auto p-2">
          {shown.length === 0 && <li className="p-6 text-center text-sm text-slate-500">{data.length ? t("palette.none") : t("palette.loading")}</li>}
          {shown.map((it, i) => (
            <li key={it.id}>
              {i === 0 && recentCount > 0 && <div className="px-3 pb-1 pt-1 text-[11px] font-semibold uppercase text-slate-400">{t("palette.recent")}</div>}
              {i === recentCount && recentCount > 0 && <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase text-slate-400">{t("palette.suggested")}</div>}
              <div id={`pal-${i}`} data-i={i} role="option" aria-selected={i === sel} onMouseMove={() => setSel(i)} onClick={() => choose(it)}
                className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ${i === sel ? "bg-brand-50 text-brand-800" : "text-slate-700"}`}>
                <span aria-hidden className="text-lg">{it.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{it.title}</span>
                  {it.extra && !it.id.startsWith("x:") && <span className="block truncate text-xs text-slate-500">{it.extra}</span>}
                </span>
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500">{it.kind}</span>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-3 border-t border-slate-100 px-4 py-2 text-[11px] text-slate-500">
          <span><kbd>↑↓</kbd> {t("palette.hint.move")}</span><span><kbd>Enter</kbd> {t("palette.hint.open")}</span><span><kbd>Esc</kbd> {t("palette.hint.close")}</span>
          <span className="ms-auto">🔒 {t("palette.local")}</span>
        </div>
      </div>
    </div>
  );
}
