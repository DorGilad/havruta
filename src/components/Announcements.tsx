/**
 * Staff announcements and course forums, read inside Havruta.
 * With a courseId: that course's tab. Without: every visible course, newest first (#/messages).
 * Lists come from the local cache (filled on sync); opening a discussion loads its replies from Moodle when online.
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type Discussion } from "../db/db";
import { courseName, isHidden, useCoursePrefs } from "../courses/prefs";
import { discussionUrl, loadPosts, markAllRead, markRead, type ForumPost } from "../moodle/forums";
import { clientFor } from "../moodle/sync";
import { safeHref } from "../lib/safe";
import { SafeHtml, htmlText } from "./SafeHtml";
import { Button, Card } from "./ui";

const when = (sec: number, lang: string) => {
  const d = Date.now() / 1000 - sec;
  const rtf = new Intl.RelativeTimeFormat(lang === "he" ? "he" : "en", { numeric: "auto" });
  if (d < 3600) return rtf.format(-Math.max(1, Math.round(d / 60)), "minute");
  if (d < 86400) return rtf.format(-Math.round(d / 3600), "hour");
  if (d < 7 * 86400) return rtf.format(-Math.round(d / 86400), "day");
  return new Intl.DateTimeFormat(lang === "he" ? "he-IL" : "en-GB", { day: "numeric", month: "short", year: d > 300 * 86400 ? "numeric" : undefined }).format(sec * 1000);
};

/** The newest items across courses: for the dashboard. */
export function useRecentDiscussions(limit = 5) {
  const prefs = useCoursePrefs();
  return useLiveQuery(async () => (await db.discussions.orderBy("modified").reverse().limit(60).toArray()).filter((d) => !isHidden(d.courseId, prefs)).slice(0, limit), [limit, prefs]);
}

export function Announcements({ courseId, initialOpen }: { courseId?: string; initialOpen?: string }) {
  const { t, i18n } = useTranslation();
  const prefs = useCoursePrefs();
  const [openId, setOpenId] = useState<string | null>(initialOpen ?? null);
  useEffect(() => { if (initialOpen) void markRead(initialOpen); }, [initialOpen]);
  const [filter, setFilter] = useState<"all" | "announcement" | "forum" | "unread">("all");
  const data = useLiveQuery(async () => {
    const list = courseId ? await db.discussions.where("courseId").equals(courseId).toArray() : await db.discussions.toArray();
    const courses = await db.courses.toArray();
    return { list, courses };
  }, [courseId]);
  if (!data) return null;
  const visible = data.list.filter((d) => courseId || !isHidden(d.courseId, prefs));
  const shown = visible
    .filter((d) => filter === "all" || (filter === "unread" ? !d.read : d.kind === filter))
    // Staff announcements first (pinned on top), then discussions; newest first in each.
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "announcement" ? -1 : 1) || Number(!!b.pinned) - Number(!!a.pinned) || b.modified - a.modified);
  const unread = visible.filter((d) => !d.read).length;
  const cname = (id: string) => courseName(data.courses.find((c) => c.id === id), prefs);
  const open = shown.find((d) => d.id === openId) ?? visible.find((d) => d.id === openId);

  if (!visible.length) {
    return (
      <Card className="py-10 text-center">
        <div className="text-4xl" aria-hidden>📣</div>
        <p className="mt-2 font-medium text-slate-700">{t("forums.emptyTitle")}</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{t("forums.emptyBody")}</p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label={t("forums.filter")} className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
          {(["all", "announcement", "forum", "unread"] as const).map((f) => (
            <button key={f} type="button" role="radio" aria-checked={filter === f} onClick={() => setFilter(f)}
              className={`min-h-9 rounded-lg px-3 text-sm transition ${filter === f ? "bg-white font-semibold text-brand-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
              {t(`forums.f.${f}`)}{f === "unread" && unread ? ` (${unread})` : ""}
            </button>
          ))}
        </div>
        {unread > 0 && <button type="button" onClick={() => void markAllRead(courseId)} className="ms-auto text-sm text-brand-700 hover:underline">✓ {t("forums.markAll")}</button>}
      </div>
      {shown.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">{t("forums.noneHere")}</p> : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {shown.map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => { setOpenId(d.id); if (!d.read) void markRead(d.id); }}
                className={`flex w-full items-start gap-3 px-4 py-3 text-start transition hover:bg-slate-50 ${openId === d.id ? "bg-brand-50/60" : ""}`}>
                <span className="relative mt-0.5 text-lg" aria-hidden>{d.kind === "announcement" ? "📣" : "💬"}
                  {!d.read && <span className="absolute -end-1 -top-0.5 h-2.5 w-2.5 rounded-full bg-brand-600 ring-2 ring-white" />}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className={`break-words ${d.read ? "text-slate-700" : "font-semibold text-slate-900"}`}>{d.subject}</span>
                    {d.pinned && <span className="text-xs" title={t("forums.pinned")}>📌</span>}
                    {d.kind === "announcement" && <span className="rounded-full bg-sky-50 px-1.5 py-0.5 text-[11px] text-sky-800 ring-1 ring-sky-200">{t("forums.staff")}</span>}
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-xs text-slate-500" dir="auto">{htmlText(d.message)}</span>
                  <span className="mt-1 block text-[11px] text-slate-400">
                    {!courseId && <><span className="font-medium text-slate-500">{cname(d.courseId)}</span> · </>}
                    {d.author && <>{d.author} · </>}{when(d.modified, i18n.language)}{d.replies > 0 && <> · {t("forums.replies", { count: d.replies })}</>}
                  </span>
                </span>
                {!d.read && <span className="sr-only">{t("forums.unread")}</span>}
              </button>
              {open?.id === d.id && <Reader d={d} onClose={() => setOpenId(null)} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Reader({ d, onClose }: { d: Discussion; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const account = useLiveQuery(async () => { const c = await db.courses.get(d.courseId); return c ? db.accounts.get(c.accountId) : undefined; }, [d.courseId]);
  const [posts, setPosts] = useState<ForumPost[] | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const site = account?.siteUrl;
  const moodle = site ? safeHref(discussionUrl(site, d.discussionId)) : undefined;
  const more = async () => {
    if (!account) return;
    setState("loading");
    try { setPosts(await loadPosts(await clientFor(account), d)); setState("idle"); } catch { setState("error"); }
  };
  return (
    <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-4">
      <div className="mx-auto max-w-3xl space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="min-w-0 flex-1 break-words text-base font-bold text-slate-900" dir="auto">{d.subject}</h3>
          {moodle && <a href={moodle} target="_blank" rel="noopener noreferrer" className="text-sm text-brand-700 hover:underline">↗ {t("forums.openMoodle")}</a>}
          <button type="button" onClick={onClose} className="min-h-9 rounded-lg px-2 text-sm text-slate-500 hover:bg-slate-100" aria-label={t("common.close")}>✕</button>
        </div>
        <p className="text-xs text-slate-500">{d.forumName}{d.author && <> · {d.author}</>} · {new Date(d.created * 1000).toLocaleString(i18n.language === "he" ? "he-IL" : "en-GB")}</p>
        {posts ? (
          <ol className="space-y-3">
            {posts.map((p, i) => (
              <li key={p.id} className={`rounded-xl bg-white p-3 ring-1 ring-slate-200 ${i ? "ms-4" : ""}`}>
                <div className="text-xs text-slate-500"><span className="font-medium text-slate-700">{p.author}</span> · {new Date(p.time * 1000).toLocaleString(i18n.language === "he" ? "he-IL" : "en-GB")}</div>
                <SafeHtml html={p.message} />
                {p.attachments.length > 0 && <ul className="mt-2 flex flex-wrap gap-2">{p.attachments.map((a) => (
                  <li key={a.fileurl}><AttachmentLink name={a.filename} url={a.fileurl} accountId={account?.id} /></li>
                ))}</ul>}
              </li>
            ))}
          </ol>
        ) : (
          <>
            <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200"><SafeHtml html={d.message} /></div>
            {(d.replies > 0 || account) && (
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="subtle" onClick={() => void more()} disabled={state === "loading" || !navigator.onLine}>
                  {state === "loading" ? t("common.loading") : d.replies > 0 ? t("forums.loadReplies", { count: d.replies }) : t("forums.loadFull")}
                </Button>
                {state === "error" && <span className="text-xs text-red-700">{t("forums.loadError")}</span>}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** Forum attachments are Moodle files: opened through the account's token, like course materials. */
function AttachmentLink({ name, url, accountId }: { name: string; url: string; accountId?: string }) {
  const open = async () => {
    const acc = accountId ? await db.accounts.get(accountId) : undefined;
    const href = acc ? (await clientFor(acc)).fileUrl(url) : url;
    const safe = safeHref(href);
    if (safe) window.open(safe, "_blank", "noopener,noreferrer");
  };
  return <button type="button" onClick={() => void open()} className="inline-flex max-w-full items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-xs text-slate-700 hover:bg-slate-200">📎 <span className="truncate">{name}</span></button>;
}

export default Announcements;
