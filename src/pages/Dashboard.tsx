import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/db";
import { INSTITUTIONS } from "../moodle/institutions";
import { syncAccount } from "../moodle/sync";
import { Alert, Button, Card, errMsg, formatDate } from "../components/ui";
import { go } from "../components/hooks";
import { RoleBadge } from "../components/RoleBadge";
import type { Course } from "../db/db";

export function Dashboard() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as "he" | "en";
  const accounts = useLiveQuery(() => db.accounts.toArray(), []);
  const courses = useLiveQuery(() => db.courses.toArray(), []);
  const now = Date.now() / 1000;
  const upcoming = useLiveQuery(() => db.assignments.where("duedate").between(now, now + 14 * 86400).sortBy("duedate"), []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function syncAll() {
    setBusy(true); setErr("");
    try { for (const a of accounts ?? []) await syncAccount(a); }
    catch (e) { setErr(errMsg(e)); }
    finally { setBusy(false); }
  }

  if (!accounts) return null;
  if (accounts.length === 0) {
    return (
      <Card className="mx-auto max-w-lg text-center">
        <h1 className="mb-2 text-xl font-bold">{t("app.tagline")}</h1>
        <p className="mb-4 text-slate-600">{t("dash.noAccounts")}</p>
        <Button onClick={() => go("connect")}>{t("dash.connect")}</Button>
      </Card>
    );
  }

  const instName = (id: string) => INSTITUTIONS.find((i) => i.id === id)?.name[lang] ?? id.replace(/^custom-/, "");
  const courseName = (id: string) => courses?.find((c) => c.id === id)?.fullname ?? "";

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold">{t("dash.title")}</h1>
          <div className="ms-auto flex gap-2">
            <Button variant="subtle" onClick={() => go("connect")}>{t("dash.connect")}</Button>
            <Button onClick={syncAll} disabled={busy}>{busy ? t("common.syncing") : t("dash.syncAll")}</Button>
          </div>
        </div>
        {err && <Alert tone="error">{err}</Alert>}
        {accounts.map((a) => {
          const list = (courses ?? []).filter((c) => c.accountId === a.id);
          const teaching = list.filter((c) => c.role === "staff");
          const learning = list.filter((c) => c.role !== "staff");
          const grid = (items: Course[]) => (
            <div className="grid gap-3 sm:grid-cols-2">
              {items.map((c) => (
                <a key={c.id} href={`#/course/${encodeURIComponent(c.id)}`} className={`block rounded-xl border bg-white p-4 shadow-sm transition hover:border-brand-600 hover:shadow ${c.role === "staff" ? "border-violet-200" : "border-slate-200"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold">{c.fullname}</div>
                    <RoleBadge role={c.role} names={c.roleNames} />
                  </div>
                  <div className="text-xs text-slate-500">{c.shortname} · {t("dash.lastSync", { date: formatDate(c.lastSync, lang) })}</div>
                </a>
              ))}
            </div>
          );
          return (
            <div key={a.id} className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-500">{instName(a.institutionId)} · {a.fullname}</h2>
              {list.length === 0 ? <p className="text-sm text-slate-500">{t("dash.noCourses")}</p> : (
                <>
                  {teaching.length > 0 && <div className="space-y-2"><h3 className="text-sm font-medium text-violet-800">🎓 {t("roles.teaching")}</h3>{grid(teaching)}</div>}
                  {learning.length > 0 && <div className="space-y-2">{teaching.length > 0 && <h3 className="text-sm font-medium text-slate-700">📚 {t("roles.learning")}</h3>}{grid(learning)}</div>}
                </>
              )}
            </div>
          );
        })}
      </div>
      <aside className="space-y-4">
        <Card>
          <h2 className="mb-3 font-semibold">{t("dash.upcoming")}</h2>
          {!upcoming?.length ? <p className="text-sm text-slate-500">{t("dash.noUpcoming")}</p> : (
            <ul className="space-y-2">
              {upcoming.map((as) => (
                <li key={as.id}>
                  <a href={`#/course/${encodeURIComponent(as.courseId)}?tab=assignments`} className="block rounded-lg p-2 hover:bg-slate-50">
                    <div className="text-sm font-medium">{as.name}</div>
                    <div className="text-xs text-slate-500">{courseName(as.courseId)}</div>
                    <div className="text-xs text-amber-700">{t("dash.due", { date: formatDate(as.duedate * 1000, lang) })}</div>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </aside>
    </div>
  );
}
