import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { safeHref } from "../lib/safe";
import { SITE_URL, whatsappUrl } from "../social/share";
import { useTranslation } from "react-i18next";
import { useOverrides } from "../components/Reminders";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type Account, type Assignment, type CourseSection } from "../db/db";
import { StaffKeyCard } from "../components/StaffKeyCard";
import { clientFor, refreshStaffRoster, setCourseCode, syncCourseContents, verifyMembership } from "../moodle/sync";
import { RoleBadge } from "../components/RoleBadge";
import { Feed } from "../components/Feed";
import { AiChat, type AiPreset, type FileSource } from "../components/AiChat";
import { Alert, Button, Card, Field, Input, Tabs, Textarea, errMsg, formatDate } from "../components/ui";
import { CourseAvatar, MODULE_ICON, courseLook, fileIcon } from "../components/look";
import { timeLeftText } from "../reminders";
import { CourseGrades } from "../components/CourseGrades";
import { syncErrorText } from "../components/syncErrors";
import { kindOf } from "../study/extract";

import { Recordings, useRecordingCount } from "../components/Recordings";
import { CourseGroups } from "../components/CourseGroups";
import { isLocalCourse } from "../courses/local";
import { go } from "../components/hooks";
const NotesTab = lazy(() => import("./NotesTab").then((m) => ({ default: m.NotesTab })));
const StaffTools = lazy(() => import("../components/StaffTools").then((m) => ({ default: m.StaffTools })));
const StudyTab = lazy(() => import("../components/Study").then((m) => ({ default: m.StudyTab })));

type Tab = "materials" | "recordings" | "assignments" | "grades" | "feed" | "exams" | "study" | "notes" | "ai" | "staff";

export function stripHtml(html: string) {
  return new DOMParser().parseFromString(html || "", "text/html").body.textContent?.replace(/\s+\n/g, "\n").trim() ?? "";
}

export function CoursePage({ courseId }: { courseId: string }) {
  const { t, i18n } = useTranslation();
  const params = new URLSearchParams(location.hash.split("?")[1]);
  const initialTab = (params.get("tab") as Tab) || (courseId.startsWith("local:") ? "notes" : "materials");
  const [tab, setTab] = useState<Tab>(initialTab);
  const course = useLiveQuery(() => db.courses.get(courseId), [courseId]);
  const sections = useLiveQuery(() => db.sections.where("courseId").equals(courseId).toArray(), [courseId]);
  const recCount = useRecordingCount(courseId, sections);
  const assignments = useLiveQuery(() => db.assignments.where("courseId").equals(courseId).sortBy("duedate"), [courseId]);
  const grades = useLiveQuery(() => db.grades.where("courseId").equals(courseId).toArray(), [courseId]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [verified, setVerified] = useState(false);
  const account = useLiveQuery(async () => { const c = await db.courses.get(courseId); return c ? db.accounts.get(c.accountId) : undefined; }, [courseId]);
  const questions = useLiveQuery(async () => {
    const c = await db.courses.get(courseId);
    if (!c) return [];
    return db.posts.where("courseHash").equals(c.courseHash).filter((p) => p.kind === "question" && !p.groupId && !p.hidden).toArray();
  }, [courseId]);

  // A personal course has no Moodle behind it: nothing to verify or sync.
  const local = courseId.startsWith("local:");
  useEffect(() => { if (local) return; verifyMembership(courseId).then(setVerified); void refreshStaffRoster(courseId); }, [courseId, local]);
  // Fetch the materials once when a course has none yet; never again on the same visit (a course with no
  // sections would otherwise sync over and over).
  const autoSynced = useRef("");
  useEffect(() => {
    if (!local && sections && sections.length === 0 && navigator.onLine && autoSynced.current !== courseId) { autoSynced.current = courseId; void refresh(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections?.length, courseId]);

  async function refresh() {
    setBusy(true); setErr("");
    try { await syncCourseContents(courseId); } catch (e) { setErr(syncErrorText(e, t)); } finally { setBusy(false); }
  }

  const overrides = useOverrides();
  if (!course) return null;
  const look = courseLook(course);
  const nowSec = Date.now() / 1000;
  const effective = (assignments ?? []).map((a) => ({ ...a, duedate: overrides[a.id]?.customDue ?? a.duedate })).sort((x, y) => x.duedate - y.duedate);
  const nextDue = course.role !== "staff" ? effective.find((a) => a.duedate > nowSec && a.submissionStatus !== "submitted") : undefined;
  const openAssignments = course.role !== "staff" ? effective.filter((a) => a.duedate > nowSec && a.submissionStatus !== "submitted").length : 0;
  const isStaff = course.role === "staff";
  const newGrades = grades?.filter((g) => g.isNew && g.itemtype !== "course" && g.itemtype !== "category").length ?? 0;
  const staffName = isStaff ? account?.fullname : undefined;
  const aiFiles = courseFiles(sections ?? [], account);
  const studyFiles = courseFiles(sections ?? [], account, (n) => !!kindOf(n));
  const material = (sections ?? []).map((s) => `## ${s.name}\n${stripHtml(s.summary)}\n${s.modules.map((m) => `- ${m.name} (${m.modname})${m.description ? `: ${stripHtml(m.description)}` : ""}`).join("\n")}`).join("\n\n");

  return (
    <div className="space-y-4">
      <a href="#/" className="inline-flex items-center gap-1 text-sm text-brand-700 hover:underline"><span className="ltr:hidden" aria-hidden>→</span><span className="rtl:hidden" aria-hidden>←</span>{t("common.back")}</a>
      <header className="relative overflow-hidden rounded-3xl p-5 shadow-sm ring-1 ring-black/5 sm:p-6" style={{ background: look.gradient }}>
        <span className="pointer-events-none absolute -end-6 -top-8 select-none text-[120px] leading-none opacity-15" aria-hidden>{look.emoji}</span>
        <div className="relative flex flex-wrap items-start gap-4">
          <CourseAvatar course={course} size={48} />
          <div className="min-w-0 flex-1 pe-10 sm:pe-0">
            <h1 className="flex flex-wrap items-center gap-2 text-xl font-extrabold text-slate-900 sm:text-2xl">{course.fullname} {!local && <RoleBadge role={course.role} names={course.roleNames} />}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
              {!local && <span className="rounded-full bg-white/70 px-2 py-0.5 text-slate-700"><bdi>{course.shortname}</bdi></span>}
              {verified && <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800" title={`${t("course.members")}: ${course.courseHash.slice(0, 10)}`}>✓ {t("course.verified")}</span>}
              {nextDue && <span className="rounded-full bg-white/70 px-2 py-0.5 text-slate-700">⏰ {t("course.nextDue", { when: timeLeftText(nextDue.duedate - Date.now() / 1000, i18n.language) })}</span>}
              {!local && <a href={whatsappUrl(t("share.courseText", { course: course.fullname, url: SITE_URL }))} target="_blank" rel="noopener noreferrer"
                className="rounded-full bg-white/70 px-2 py-0.5 font-medium text-emerald-800 hover:bg-white">💬 {t("share.whatsappCourse")}</a>}
              {isLocalCourse(course) && <span className="rounded-full bg-white/70 px-2 py-0.5 text-slate-700">📒 {t("local.badge")}</span>}
              {isLocalCourse(course) && <button type="button" className="rounded-full bg-white/70 px-2 py-0.5 text-red-700 hover:bg-white" onClick={async () => {
                if (!confirm(t("local.deleteConfirm", { name: course.fullname }))) return;
                const { deleteLocalCourse } = await import("../courses/local"); await deleteLocalCourse(course.id); go("");
              }}>🗑 {t("local.delete")}</button>}
            </div>
          </div>
          {!isLocalCourse(course) && <Button variant="subtle" className="absolute -top-1 -end-1 !bg-white/80 !px-2.5 backdrop-blur sm:static sm:!px-3.5" onClick={refresh} disabled={busy} title={t("course.refresh")}>
            <span aria-hidden className={busy ? "inline-block animate-spin" : ""}>🔄</span>
            <span className="sr-only sm:not-sr-only">{busy ? t("common.syncing") : t("course.refresh")}</span>
          </Button>}
        </div>
      </header>
      {err && <Alert tone="error">{err}</Alert>}
      {isLocalCourse(course) ? <Tabs value={tab} onChange={setTab} items={[
        { id: "notes", label: t("course.notes"), icon: "📓" },
        { id: "study", label: t("course.study"), icon: "📚" },
        { id: "ai", label: t("course.ai"), icon: "✨" },
      ]} /> : <Tabs value={tab} onChange={setTab} items={[
        { id: "materials", label: t("course.materials"), icon: "📂" },
        ...(recCount ? [{ id: "recordings" as const, label: t("rec.tab"), icon: "🎥", badge: recCount }] : []),
        { id: "assignments", label: t("course.assignments"), icon: "📝", badge: openAssignments },
        ...(course.role !== "staff" ? [{ id: "grades" as const, label: t("course.grades"), icon: "📊", badge: newGrades || undefined }] : []),
        { id: "feed", label: t("course.feed"), icon: "💬" },
        { id: "exams", label: t("course.exams"), icon: "🗂️" },
        { id: "study", label: t("course.study"), icon: "📚" },
        { id: "notes", label: t("course.notes"), icon: "📓" },
        { id: "ai", label: t("course.ai"), icon: "✨" },
        ...(isStaff ? [{ id: "staff" as const, label: t("staffTools.tab"), icon: "🎓" }] : []),
      ]} />}
      {tab === "recordings" && sections && <Recordings full courseId={courseId} moodleId={course.moodleId} sections={sections} account={account} />}
      {tab === "staff" && isStaff && <Suspense fallback={null}><StaffTools course={course} account={account} /></Suspense>}
      {tab === "materials" && (
        !sections?.length ? (busy ? <MaterialsSkeleton /> : <EmptyState icon="📂" text={t("course.noMaterials")} />) : (
          <div className="space-y-3">
            <Recordings courseId={courseId} moodleId={course.moodleId} sections={sections} account={account} onOpenTab={() => setTab("recordings")} />
            {sections.map((s, i) => (
              <details key={s.id} open={i < 4} className="group animate-fade-up rounded-2xl border border-slate-200/80 bg-white shadow-sm open:shadow" style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}>
                <summary className="flex cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold" style={{ background: look.soft, color: look.strong }}>{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-semibold">{s.name}</h2>
                    {s.summary && <p className="line-clamp-1 text-xs text-slate-500 group-open:line-clamp-none">{stripHtml(s.summary)}</p>}
                  </div>
                  <span className="rounded-full bg-slate-100 px-2 text-xs text-slate-500">{s.modules.length}</span>
                  <span aria-hidden className="text-slate-400 transition group-open:rotate-180">⌄</span>
                </summary>
                <ul className="space-y-1 border-t border-slate-100 p-3">
                  {s.modules.map((m) => (
                    <li key={m.id} className="flex flex-wrap items-center gap-2 rounded-xl px-2 py-1.5 text-sm hover:bg-slate-50">
                      <span aria-hidden className="text-lg">{MODULE_ICON[m.modname] ?? "📌"}</span>
                      <span className="min-w-0 flex-1">
                        {safeHref(m.url, { allowHttp: true }) ? <a href={safeHref(m.url, { allowHttp: true })} target="_blank" rel="noopener noreferrer" className="font-medium text-slate-800 hover:text-brand-700 hover:underline">{m.name}</a> : <span className="font-medium text-slate-800">{m.name}</span>}
                        <span className="ms-2 text-xs text-slate-400">{t(`mod.${m.modname}`, { defaultValue: m.modname })}</span>
                      </span>
                      {m.files?.map((f) => <FileLink key={f.fileurl} courseId={courseId} file={f} />)}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        )
      )}
      {tab === "assignments" && (
        !assignments?.length ? <EmptyState icon="🎉" text={t("course.noAssignments")} /> :
          <div className="space-y-3">{assignments.map((a) => <AssignmentCard key={a.id} a={a} lang={i18n.language} isStaff={isStaff} courseName={course.fullname} files={aiFiles} />)}</div>
      )}
      {tab === "grades" && course.role !== "staff" && <CourseGrades courseId={courseId} />}
      {tab === "feed" && <CourseGroups course={course} />}
      {tab === "feed" && isStaff && account && <StaffKeyCard courseId={course.id} courseHash={course.courseHash} moodleUserId={account.userId} siteUrl={account.siteUrl} />}
      {tab === "feed" && <Feed courseHash={course.courseHash} courseKey={course.courseKey} context={`${course.fullname} ${course.shortname}`} staffName={staffName} />}
      {tab === "exams" && <CourseCode courseId={course.id} code={course.courseCode} />}
      {tab === "exams" && <Feed key="exams" exams courseHash={course.courseHash} courseKey={course.courseKey} context={`${course.fullname} ${course.shortname}`} staffName={staffName} showAds={false} />}
      {tab === "notes" && <Suspense fallback={<MaterialsSkeleton />}><NotesTab courseId={courseId} courseName={course.fullname} open={params.get("note") ?? undefined} /></Suspense>}
      {tab === "study" && <Suspense fallback={<MaterialsSkeleton />}><StudyTab courseId={courseId} files={studyFiles} courseName={course.fullname} /></Suspense>}
      {tab === "ai" && (
        <AiChat key={`${courseId}:${isStaff}`} scope={`course:${courseId}`} about={`${course.fullname} (${course.shortname})`} who={isStaff ? "staff" : "student"}
          contextLabel={isStaff ? t("chat.courseCtxStaff") : t("chat.courseCtx", { n: sections?.length ?? 0 })}
          context={courseContext(material, assignments ?? [], isStaff ? questions ?? [] : [], i18n.language)}
          presets={t(`chatPresets.course.${isStaff ? "staff" : "student"}`, { returnObjects: true }) as AiPreset[]}
          courseHash={course.courseHash} shareTitle={`${course.fullname} — AI`} files={aiFiles} />
      )}
    </div>
  );
}

function FileLink({ courseId, file }: { courseId: string; file: { filename: string; fileurl: string } }) {
  return (
    <button className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 transition hover:border-brand-600 hover:text-brand-700 active:scale-95" onClick={async () => {
      const course = await db.courses.get(courseId);
      const acc = course && (await db.accounts.get(course.accountId));
      if (acc) window.open((await clientFor(acc)).fileUrl(file.fileurl), "_blank", "noopener");
    }}><span aria-hidden>{fileIcon(file.filename)}</span><bdi className="truncate">{file.filename}</bdi></button>
  );
}

function AssignmentCard({ a, lang, isStaff, courseName, files }: { a: Assignment; lang: string; isStaff: boolean; courseName: string; files: FileSource[] }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<"none" | "plan" | "submit">("none");
  const ai = (
    <AiChat compact scope={`assign:${a.id}`} about={`${courseName} — ${a.name}`} who={isStaff ? "staff" : "student"} contextLabel={t("chat.assignCtx")}
      context={`Assignment: ${a.name}\nDue: ${a.duedate ? new Date(a.duedate * 1000).toLocaleString(lang) : "-"}\n\nInstructions:\n${stripHtml(a.intro) || "(no instructions in Moodle)"}`}
      presets={t(`chatPresets.assign.${isStaff ? "staff" : "student"}`, { returnObjects: true }) as AiPreset[]} shareTitle={`${a.name} — AI`} files={files} />
  );
  return (
    <Card className="animate-fade-up">
      <div className="flex flex-wrap items-start gap-3">
        <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-xl">📝</span>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">{a.name}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
            <DueChip due={a.duedate} lang={lang} submitted={a.submissionStatus === "submitted"} />
            {a.submissionStatus && <StatusChip status={a.submissionStatus} />}
          </div>
        </div>
        {isStaff ? (
          <div className="ms-auto flex items-center gap-2">
            <span className="text-xs text-slate-500">{t("roles.staffAssignmentNote")}</span>
            <Button variant={mode === "plan" ? "primary" : "subtle"} onClick={() => setMode(mode === "plan" ? "none" : "plan")}>✨ {t("chat.assignAi")}</Button>
          </div>
        ) : (
          <div className="ms-auto flex gap-2">
            <Button variant={mode === "plan" ? "primary" : "subtle"} onClick={() => setMode(mode === "plan" ? "none" : "plan")}>✨ {t("chat.assignAi")}</Button>
            <Button variant={mode === "submit" ? "primary" : "subtle"} onClick={() => setMode(mode === "submit" ? "none" : "submit")}>📤 {t("assign.submit")}</Button>
          </div>
        )}
      </div>
      {a.intro && <p className="prose-pre mt-2 text-sm text-slate-600">{stripHtml(a.intro)}</p>}
      {mode === "plan" && <div className="mt-3">{ai}</div>}
      {mode === "submit" && <GuidedSubmit a={a} />}
    </Card>
  );
}

/** Guided submission: draft first, explicit confirmation before submit-for-grading. */
function GuidedSubmit({ a }: { a: Assignment }) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [drafted, setDrafted] = useState(false);
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function client() {
    const course = await db.courses.get(a.courseId);
    const acc = course && (await db.accounts.get(course.accountId));
    if (!acc) throw new Error("No account");
    return clientFor(acc);
  }

  async function saveDraft() {
    setBusy(true); setMsg(null);
    try {
      const c = await client();
      const draftItemId = file ? await c.uploadDraft(file) : undefined;
      await c.saveSubmission(a.assignId, { text: text || undefined, draftItemId });
      setDrafted(true);
      setMsg({ tone: "success", text: t("assign.draftSaved") });
    } catch (e) { setMsg({ tone: "error", text: errMsg(e) }); } finally { setBusy(false); }
  }

  async function finalSubmit() {
    setBusy(true); setMsg(null);
    try {
      await (await client()).submitForGrading(a.assignId, true);
      await db.assignments.update(a.id, { submissionStatus: "submitted" });
      setMsg({ tone: "success", text: t("assign.submitted") });
    } catch (e) { setMsg({ tone: "error", text: errMsg(e) }); } finally { setBusy(false); }
  }

  return (
    <div className="mt-3 space-y-3 rounded-xl bg-slate-50 p-4">
      <h4 className="font-semibold">{t("assign.guidedTitle")}</h4>
      <Alert tone="warn">{t("assign.integrity")}</Alert>
      <Field label={t("assign.text")}><Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      <Field label={t("assign.file")}><Input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
      <Button variant="subtle" onClick={saveDraft} disabled={busy || (!text && !file)}>{t("assign.saveDraft")}</Button>
      {drafted && (
        <div className="space-y-2 border-t border-slate-200 pt-3">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" />
            {t("assign.finalConfirm")}
          </label>
          <Button onClick={finalSubmit} disabled={!confirmed || busy}>{t("assign.final")}</Button>
        </div>
      )}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
    </div>
  );
}

function DueChip({ due, lang, submitted }: { due: number; lang: string; submitted: boolean }) {
  const { t } = useTranslation();
  if (!due) return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{t("assign.noDue")}</span>;
  const left = due - Date.now() / 1000;
  const cls = submitted ? "bg-slate-100 text-slate-600" : left < 0 ? "bg-slate-200 text-slate-600" : left < 86400 ? "bg-red-50 text-red-700" : left < 3 * 86400 ? "bg-amber-50 text-amber-800" : "bg-sky-50 text-sky-800";
  return <span className={`rounded-full px-2 py-0.5 ${cls}`} title={formatDate(due * 1000, lang)}>⏰ {formatDate(due * 1000, lang)}{left > 0 && !submitted ? ` · ${timeLeftText(left, lang)}` : ""}</span>;
}

function StatusChip({ status }: { status: string }) {
  const { t } = useTranslation();
  const cls = status === "submitted" ? "bg-emerald-50 text-emerald-800" : status === "draft" ? "bg-violet-50 text-violet-800" : "bg-slate-100 text-slate-600";
  const icon = status === "submitted" ? "✓" : status === "draft" ? "✎" : "•";
  return <span className={`rounded-full px-2 py-0.5 font-medium ${cls}`}>{icon} {t(`assign.statusName.${status}`, { defaultValue: status })}</span>;
}

export function EmptyState({ icon, text }: { icon: string; text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-10 text-center">
      <span className="animate-float text-4xl" aria-hidden>{icon}</span>
      <p className="max-w-sm text-sm text-slate-500">{text}</p>
    </div>
  );
}

function MaterialsSkeleton() {
  return <div className="animate-pulse space-y-3" aria-hidden>{[0, 1, 2].map((i) => <div key={i} className="h-16 rounded-2xl bg-slate-200/70" />)}</div>;
}

const AI_FILE = /\.(pdf|png|jpe?g|gif|webp|txt|md|py|c|h|cpp|java|js|ts|json|csv|tex|m|r|sql)$/i;

/** Course files the AI chat can read, downloaded from Moodle only when picked. */
function courseFiles(sections: CourseSection[], account?: Account, accept: (name: string) => boolean = (n) => AI_FILE.test(n)): FileSource[] {
  if (!account) return [];
  return sections.flatMap((s) => s.modules.flatMap((m) => (m.files ?? []).filter((f) => accept(f.filename)).map((f) => ({
    name: f.filename,
    load: async () => {
      const r = await fetch((await clientFor(account)).fileUrl(f.fileurl));
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.blob();
    },
  }))));
}

const MAX_MATERIAL = 150_000;

/** What the course chat sees: the syllabus from Moodle, what is due, and (for staff) recent questions. */
function courseContext(material: string, assignments: Assignment[], questions: { title?: string; body: string }[], lang: string) {
  const now = Date.now() / 1000;
  const open = assignments.filter((a) => a.duedate > now).map((a) => `- ${a.name}: ${new Date(a.duedate * 1000).toLocaleDateString(lang)}`).join("\n");
  const parts = [`Today: ${new Date().toLocaleDateString(lang)}`, `# Course content from Moodle\n${material.slice(0, MAX_MATERIAL) || "(not synced yet)"}`];
  if (open) parts.push(`# Upcoming deadlines\n${open}`);
  if (questions.length) parts.push(`# Recent student questions in the course feed\n${questions.slice(-60).map((q) => `- ${q.title ? q.title + ": " : ""}${q.body.slice(0, 600)}`).join("\n")}`);
  return parts.join("\n\n");
}

/** The code that links this course across semesters, with a way to fix it. */
function CourseCode({ courseId, code }: { courseId: string; code?: string }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(code ?? "");
  if (!code) return null;
  const save = async (v: string) => { const next = await setCourseCode(courseId, v); setValue(next); setEditing(false); };
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600" title={t("semesters.codeHint")}>
      <span>🔗 {t("semesters.code")}:</span>
      {editing ? (
        <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); void save(value); }}>
          <input dir="auto" value={value} onChange={(e) => setValue(e.target.value)} maxLength={60} aria-label={t("semesters.code")} className="rounded border border-slate-300 px-2 py-0.5" />
          <button type="submit" className="text-brand-700 underline">{t("semesters.save")}</button>
          <button type="button" className="text-slate-500 underline" onClick={() => void save("")}>{t("semesters.reset")}</button>
        </form>
      ) : (
        <>
          <bdi className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">{code}</bdi>
          <button type="button" className="text-brand-700 underline" onClick={() => { setValue(code); setEditing(true); }}>{t("semesters.edit")}</button>
        </>
      )}
    </div>
  );
}
