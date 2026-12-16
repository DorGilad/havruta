import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type Assignment } from "../db/db";
import { clientFor, syncCourseContents, verifyMembership } from "../moodle/sync";
import { prompts } from "../llm/client";
import { Feed } from "../components/Feed";
import { AiPanel } from "../components/AiPanel";
import { Alert, Button, Card, Field, Input, Tabs, Textarea, errMsg, formatDate } from "../components/ui";

type Tab = "materials" | "assignments" | "feed" | "ai";

export function stripHtml(html: string) {
  return new DOMParser().parseFromString(html || "", "text/html").body.textContent?.replace(/\s+\n/g, "\n").trim() ?? "";
}

export function CoursePage({ courseId }: { courseId: string }) {
  const { t, i18n } = useTranslation();
  const initialTab = (new URLSearchParams(location.hash.split("?")[1]).get("tab") as Tab) || "materials";
  const [tab, setTab] = useState<Tab>(initialTab);
  const course = useLiveQuery(() => db.courses.get(courseId), [courseId]);
  const sections = useLiveQuery(() => db.sections.where("courseId").equals(courseId).toArray(), [courseId]);
  const assignments = useLiveQuery(() => db.assignments.where("courseId").equals(courseId).sortBy("duedate"), [courseId]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [verified, setVerified] = useState(false);

  useEffect(() => { verifyMembership(courseId).then(setVerified); }, [courseId]);
  useEffect(() => {
    if (sections && sections.length === 0 && navigator.onLine) void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections?.length]);

  async function refresh() {
    setBusy(true); setErr("");
    try { await syncCourseContents(courseId); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }

  if (!course) return null;
  const material = (sections ?? []).map((s) => `## ${s.name}\n${stripHtml(s.summary)}\n${s.modules.map((m) => `- ${m.name} (${m.modname})${m.description ? `: ${stripHtml(m.description)}` : ""}`).join("\n")}`).join("\n\n");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-2">
        <div>
          <a href="#/" className="text-sm text-brand-700 hover:underline">← {t("common.back")}</a>
          <h1 className="text-xl font-bold">{course.fullname}</h1>
          <p className="text-xs text-slate-500">{course.shortname}{verified && <> · ✓ {t("course.verified")}</>} · {t("course.members")}: <code dir="ltr">{course.courseHash.slice(0, 10)}</code></p>
        </div>
        <Button variant="subtle" className="ms-auto" onClick={refresh} disabled={busy}>{busy ? t("common.syncing") : t("course.refresh")}</Button>
      </div>
      {err && <Alert tone="error">{err}</Alert>}
      <Tabs value={tab} onChange={setTab} items={[
        { id: "materials", label: t("course.materials") },
        { id: "assignments", label: t("course.assignments") },
        { id: "feed", label: t("course.feed") },
        { id: "ai", label: t("course.ai") },
      ]} />
      {tab === "materials" && (
        !sections?.length ? <p className="text-sm text-slate-500">{t("course.noMaterials")}</p> : (
          <div className="space-y-3">
            {sections.map((s) => (
              <Card key={s.id}>
                <h2 className="font-semibold">{s.name}</h2>
                {s.summary && <p className="mt-1 text-sm text-slate-600">{stripHtml(s.summary)}</p>}
                <ul className="mt-2 space-y-1">
                  {s.modules.map((m) => (
                    <li key={m.id} className="text-sm">
                      <span className="me-2 rounded bg-slate-100 px-1.5 text-xs text-slate-600">{m.modname}</span>
                      {m.url ? <a href={m.url} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">{m.name}</a> : m.name}
                      {m.files?.map((f) => <FileLink key={f.fileurl} courseId={courseId} file={f} />)}
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        )
      )}
      {tab === "assignments" && (
        !assignments?.length ? <p className="text-sm text-slate-500">{t("course.noAssignments")}</p> :
          <div className="space-y-3">{assignments.map((a) => <AssignmentCard key={a.id} a={a} lang={i18n.language} />)}</div>
      )}
      {tab === "feed" && <Feed courseHash={course.courseHash} context={`${course.fullname} ${course.shortname}`} />}
      {tab === "ai" && (
        <AiPanel label={t("ai.summarize")} title={`${course.fullname} — summary`} courseHash={course.courseHash}
          disabledReason={material ? undefined : t("ai.noMaterial")}
          buildPrompt={async () => prompts.summarize(course.fullname, material)} />
      )}
    </div>
  );
}

function FileLink({ courseId, file }: { courseId: string; file: { filename: string; fileurl: string } }) {
  return (
    <button className="ms-2 text-xs text-sky-700 hover:underline" onClick={async () => {
      const course = await db.courses.get(courseId);
      const acc = course && (await db.accounts.get(course.accountId));
      if (acc) window.open((await clientFor(acc)).fileUrl(file.fileurl), "_blank", "noopener");
    }}>📎 {file.filename}</button>
  );
}

function AssignmentCard({ a, lang }: { a: Assignment; lang: string }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<"none" | "plan" | "submit">("none");
  return (
    <Card>
      <div className="flex flex-wrap items-start gap-2">
        <div>
          <h3 className="font-semibold">{a.name}</h3>
          <p className="text-xs text-amber-700">{a.duedate ? t("dash.due", { date: formatDate(a.duedate * 1000, lang) }) : t("assign.noDue")}</p>
          {a.submissionStatus && <p className="text-xs text-slate-500">{t("assign.status", { status: a.submissionStatus })}</p>}
        </div>
        <div className="ms-auto flex gap-2">
          <Button variant="subtle" onClick={() => setMode(mode === "plan" ? "none" : "plan")}>{t("assign.plan")}</Button>
          <Button variant="subtle" onClick={() => setMode(mode === "submit" ? "none" : "submit")}>{t("assign.submit")}</Button>
        </div>
      </div>
      {a.intro && <p className="prose-pre mt-2 text-sm text-slate-600">{stripHtml(a.intro)}</p>}
      {mode === "plan" && <div className="mt-3"><AiPanel label={t("assign.plan")} title={`${a.name} — plan`} buildPrompt={async () => prompts.assignmentHelp(a.name, stripHtml(a.intro))} /></div>}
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
