import { courseName } from "../courses/prefs";
import { useEffect, useState } from "react";
import { whatsappUrl } from "../social/share";
import { useTranslation } from "react-i18next";
import { useLiveQuery } from "dexie-react-hooks";
import QRCode from "qrcode";
import { db, type Group } from "../db/db";
import { createGroup, inviteLink, leaveGroup } from "../social/groups";
import { setGroupOpen } from "../social/openGroups";
import { identity } from "../social/nostr";
import { OpenChoice } from "../components/CourseGroups";
import { useModeration } from "../components/ModerationUI";
import { Feed } from "../components/Feed";
import { GroupBoard } from "../components/GroupBoard";
import { CourseAvatar } from "../components/look";
import { StudyRoomCard } from "../components/StudyRoom";
import { AiChat, type AiPreset } from "../components/AiChat";
import { groupContext } from "../components/aiContext";
import { Alert, Button, Card, Field, Input, Select, Tabs } from "../components/ui";
import { go } from "../components/hooks";

export function GroupsPage({ groupId }: { groupId?: string }) {
  const { t } = useTranslation();
  const groups = useLiveQuery(() => db.groups.toArray(), []);
  const courses = useLiveQuery(() => db.courses.toArray(), []);
  const [name, setName] = useState("");
  const [courseHash, setCourseHash] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const { myLock } = useModeration();
  const current = groups?.find((g) => g.id === groupId);

  if (current) return <GroupView g={current} courseName={courseName(courses?.find((c) => c.courseHash === current.courseHash))} />;
  // (staff features in groups use the same course role; see GroupView)

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_320px]">
      <div className="space-y-3">
        <h1 className="text-2xl font-extrabold text-brand-800">👥 {t("groups.title")}</h1>
        <p className="text-sm text-slate-600">{t("groups.intro")}</p>
        {!groups?.length ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-10 text-center">
            <span className="animate-float text-4xl" aria-hidden>🤝</span>
            <p className="max-w-sm text-sm text-slate-500">{t("groups.empty")}</p>
            <button type="button" className="mt-1 min-h-9 rounded-lg bg-brand-700 px-3 text-xs font-semibold text-white hover:bg-brand-800"
              onClick={() => { const f = document.querySelector<HTMLInputElement>("form input[required]"); f?.scrollIntoView({ behavior: "smooth", block: "center" }); f?.focus(); }}>➕ {t("share.firstGroup")}</button>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {groups.map((g, i) => {
              const c = courses?.find((x) => x.courseHash === g.courseHash);
              return (
                <a key={g.id} href={`#/groups/${g.id}`} style={{ animationDelay: `${i * 60}ms` }} className="lift flex animate-fade-up items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  {c ? <CourseAvatar course={c} size={40} /> : <span className="text-3xl" aria-hidden>👥</span>}
                  <div className="min-w-0">
                    <div className="font-semibold">{g.name}</div>
                    <div className="truncate text-xs text-slate-500">{courseName(c)}</div>
                  </div>
                  <span aria-hidden className="ms-auto text-slate-300"><span className="ltr:hidden">‹</span><span className="rtl:hidden">›</span></span>
                </a>
              );
            })}
          </div>
        )}
      </div>
      <Card>
        {myLock ? <Alert tone="error">⛔ {t("groups.locked")}</Alert> : <form className="space-y-3" onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim() || !courseHash) return;
          const g = await createGroup(name.trim(), courseHash, isOpen);
          setName("");
          go(`groups/${g.id}`);
        }}>
          <h2 className="font-semibold">{t("groups.create")}</h2>
          <Field label={t("groups.name")}><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label={t("groups.course")}>
            <Select required value={courseHash} onChange={(e) => setCourseHash(e.target.value)}>
              <option value="" />
              {courses?.map((c) => <option key={c.id} value={c.courseHash}>{courseName(c)}</option>)}
            </Select>
          </Field>
          <OpenChoice value={isOpen} onChange={setIsOpen} />
          <Button type="submit">{t("groups.create")}</Button>
        </form>}
      </Card>
    </div>
  );
}

function GroupView({ g, courseName }: { g: Group; courseName: string }) {
  const { t } = useTranslation();
  const staffName = useLiveQuery(async () => {
    const c = await db.courses.where("courseHash").equals(g.courseHash).first();
    if (c?.role !== "staff") return undefined;
    return (await db.accounts.get(c.accountId))?.fullname;
  }, [g.courseHash]);
  const link = inviteLink(g);
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const course = useLiveQuery(() => db.courses.where("courseHash").equals(g.courseHash).first(), [g.courseHash]);
  useEffect(() => { QRCode.toDataURL(link, { margin: 1, width: 440, color: { dark: "#1e3a5f", light: "#ffffff" } }).then(setQr); }, [link]);
  const canShare = typeof navigator !== "undefined" && !!navigator.share;
  const [view, setView] = useState<"feed" | "board">(() => (new URLSearchParams(location.hash.split("?")[1] ?? "").get("tab") === "board" ? "board" : "feed"));

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-3">
        <a href="#/groups" className="inline-flex items-center gap-1 text-sm text-brand-700 hover:underline"><span className="ltr:hidden" aria-hidden>→</span><span className="rtl:hidden" aria-hidden>←</span>{t("common.back")}</a>
        <div className="flex items-center gap-3">
          {course ? <CourseAvatar course={course} size={48} /> : <span className="text-4xl" aria-hidden>👥</span>}
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-extrabold text-brand-800">{g.name}</h1>
            <p className="text-xs text-slate-500">🔒 {t("groups.encrypted")} · {courseName} · {g.open ? `🌐 ${t("courseGroups.openBadge")}` : t("courseGroups.privateBadge")}</p>
          </div>
          <Button variant="subtle" className="lg:hidden" onClick={() => {
            if (canShare) navigator.share({ title: g.name, text: t("groups.shareText", { name: g.name, course: courseName }), url: link }).catch(() => {});
            else document.getElementById("invite")?.scrollIntoView({ behavior: "smooth" });
          }}>📨 {t("groups.inviteFriends")}</Button>
        </div>
        <StudyRoomCard group={g} staffName={staffName} />
        <GroupAi g={g} courseName={courseName} />
        <Tabs value={view} onChange={setView} items={[{ id: "feed", icon: "💬", label: t("kanban.feedTab") }, { id: "board", icon: "🗂️", label: t("kanban.title") }]} />
        {view === "board" ? <GroupBoard g={g} /> : <Feed courseHash={g.courseHash} groupId={g.id} context={courseName} showAds={false} staffName={staffName} />}
      </div>
      <div id="invite" className="scroll-mt-20"><Card className="h-fit space-y-3 lg:sticky lg:top-20">
        <h2 className="font-semibold">📨 {t("groups.invite")}</h2>
        <p className="text-xs text-slate-500">{t("groups.inviteHow")}</p>
        {qr && <div className="mx-auto w-fit animate-pop rounded-2xl bg-white p-2 shadow-inner ring-1 ring-slate-200"><img src={qr} alt={t("groups.invite")} width={200} height={200} className="rounded-lg" /></div>}
        <div className="grid gap-2">
          {canShare && (
            <Button onClick={() => navigator.share({ title: g.name, text: t("groups.shareText", { name: g.name, course: courseName }), url: link }).catch(() => {})}>
              📤 {t("groups.share")}
            </Button>
          )}
          <Button variant="subtle" onClick={() => {
            // The link carries the group key: say so before it goes to a chat with other people in it.
            if (confirm(t("share.groupWarn"))) window.open(whatsappUrl(`${t("groups.shareText", { name: g.name, course: courseName })} ${link}`), "_blank", "noopener,noreferrer");
          }}>💬 {t("share.whatsappGroup")}</Button>
          <Button variant={canShare ? "subtle" : "primary"} onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
            {copied ? `✓ ${t("common.copied")}` : `🔗 ${t("groups.copyLink")}`}
          </Button>
        </div>
        <p className="text-xs text-slate-500">{t("groups.inviteNote")}</p>
        <OpenToggle g={g} />
        <button type="button" className="w-full rounded-lg py-1.5 text-xs text-red-600 transition hover:bg-red-50" onClick={async () => { if (confirm(t("groups.leaveConfirm"))) { await leaveGroup(g.id); go("groups"); } }}>
          🚪 {t("groups.leave")}
        </button>
      </Card></div>
    </div>
  );
}

/** The creator can open the group to everyone in the course, or close it again. */
function OpenToggle({ g }: { g: Group }) {
  const { t } = useTranslation();
  const myPk = useLiveQuery(() => identity().then((i) => i.pk, () => ""), []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!myPk || (g.owner && g.owner !== myPk) || (!g.owner && !g.open && g.joinedAt)) return null;
  return (
    <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-xs">
      <p className="text-slate-600">{g.open ? t("courseGroups.isOpen") : t("courseGroups.isPrivate")}</p>
      <Button variant="subtle" disabled={busy} onClick={async () => {
        if (g.open && !confirm(t("courseGroups.closeConfirm"))) return;
        setBusy(true); setErr("");
        try { await setGroupOpen(g, !g.open); } catch { setErr(t("courseGroups.notOwner")); } finally { setBusy(false); }
      }}>{g.open ? `🔒 ${t("courseGroups.close")}` : `🌐 ${t("courseGroups.openIt")}`}</Button>
      {err && <p className="text-red-600">{err}</p>}
    </div>
  );
}

function GroupAi({ g, courseName }: { g: Group; courseName: string }) {
  const { t } = useTranslation();
  const posts = useLiveQuery(() => db.posts.where("groupId").equals(g.id).filter((p) => !p.hidden).sortBy("createdAt"), [g.id]) ?? [];
  return (
    <details className="group rounded-2xl border border-slate-200 bg-white shadow-sm">
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4">
        <span className="text-2xl" aria-hidden>✨</span>
        <span className="flex-1"><span className="block font-semibold">{t("chat.aiTitle")}</span><span className="block text-xs text-slate-500">{t("chat.aiSub")}</span></span>
        <span aria-hidden className="text-slate-400 transition group-open:rotate-180">⌄</span>
      </summary>
      <div className="border-t border-slate-100 p-3">
        {!posts.length && <p className="mb-2 text-xs text-slate-500">{t("chat.groupEmpty")}</p>}
        <AiChat scope={`group:${g.id}`} about={`${t("chat.aiTitle")}: ${g.name} · ${courseName}`} contextLabel={t("chat.groupCtx", { n: posts.length })}
          context={groupContext(posts)} presets={t("chatPresets.group", { returnObjects: true }) as AiPreset[]}
          courseHash={g.courseHash} groupId={g.id} shareTitle={`${g.name} — AI`} />
      </div>
    </details>
  );
}
