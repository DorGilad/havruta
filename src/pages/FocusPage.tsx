import { courseName } from "../courses/prefs";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/db";
import { PRESETS, heatmap, level, minutesByCourse, streak } from "../planner/focus";
import { Button, Card, Field, Input, Select } from "../components/ui";

type Phase = "work" | "rest";
interface Run { phase: Phase; endsAt: number | null; left: number; workMin: number; restMin: number; startedAt: number }

const MUTE_KEY = "havruta.focus.muted";

/** A short soft chime, made with Web Audio (no sound file to download). */
function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.2);
    g.connect(ctx.destination);
    for (const [f, at] of [[880, 0], [660, 0.25]] as const) {
      const o = ctx.createOscillator();
      o.type = "sine"; o.frequency.value = f; o.connect(g);
      o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + 0.9);
    }
    setTimeout(() => void ctx.close(), 1500);
  } catch { /* no audio: the visual cue still shows */ }
}

async function notify(title: string, body: string) {
  if (!document.hidden || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try { (await navigator.serviceWorker?.ready)?.showNotification(title, { body, tag: "havruta-focus", icon: "./icon-192.png" }); }
  catch { new Notification(title, { body }); }
}

export function FocusPage() {
  const { t, i18n } = useTranslation();
  const blockId = new URLSearchParams(location.hash.split("?")[1]).get("block") ?? undefined;
  const block = useLiveQuery(() => (blockId ? db.studyBlocks.get(blockId) : undefined), [blockId]);
  const courses = useLiveQuery(() => db.courses.toArray(), []) ?? [];
  const sessions = useLiveQuery(() => db.studySessions.where("start").above(Date.now() - 91 * 86400e3).toArray(), []) ?? [];
  const [courseId, setCourseId] = useState("");
  const [preset, setPreset] = useState<string>("50");
  const [custom, setCustom] = useState({ work: 40, rest: 8 });
  const [run, setRun] = useState<Run | null>(null);
  const [now, setNow] = useState(Date.now());
  const [muted, setMuted] = useState(() => localStorage.getItem(MUTE_KEY) === "1");
  const runRef = useRef(run);
  runRef.current = run;

  useEffect(() => { if (block?.courseId) setCourseId(block.courseId); }, [block?.courseId]);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(i); }, []);

  const p = PRESETS.find((x) => x.id === preset);
  const workMin = p ? p.work : Math.max(1, custom.work);
  const restMin = p ? p.rest : Math.max(1, custom.rest);
  const left = run ? (run.endsAt ? Math.max(0, run.endsAt - now) : run.left) : workMin * 60_000;

  async function log(minutes: number, startedAt: number) {
    if (minutes < 1) return;
    await db.studySessions.put({ id: crypto.randomUUID(), start: startedAt, minutes: Math.round(minutes), courseId: courseId || undefined, blockId, updatedAt: Date.now() });
  }

  // Phase change, checked on every tick (end times, not counting ticks, so a throttled background tab stays right).
  useEffect(() => {
    const r = runRef.current;
    if (!r?.endsAt || now < r.endsAt) return;
    if (!muted) chime();
    if (r.phase === "work") {
      void log(r.workMin, r.startedAt);
      void notify(t("focus.breakTitle"), t("focus.breakBody", { count: r.restMin }));
      setRun({ ...r, phase: "rest", endsAt: Date.now() + r.restMin * 60_000, left: 0, startedAt: Date.now() });
    } else {
      void notify(t("focus.backTitle"), t("focus.backBody"));
      setRun(null);
    }
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = () => setRun({ phase: "work", endsAt: Date.now() + workMin * 60_000, left: 0, workMin, restMin, startedAt: Date.now() });
  const pause = () => run?.endsAt && setRun({ ...run, endsAt: null, left: run.endsAt - Date.now() });
  const resume = () => run && !run.endsAt && setRun({ ...run, endsAt: Date.now() + run.left });
  const stop = async () => {
    if (run?.phase === "work") await log((run.workMin * 60_000 - left) / 60_000, run.startedAt);
    setRun(null);
  };

  const mm = String(Math.floor(left / 60_000)).padStart(2, "0");
  const ss = String(Math.floor((left % 60_000) / 1000)).padStart(2, "0");
  const total = (run?.phase === "rest" ? run.restMin : run?.workMin ?? workMin) * 60_000;
  const frac = Math.min(1, 1 - left / total);
  const R = 88, C = 2 * Math.PI * R;

  const days = heatmap(sessions, 91);
  const weekFrom = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - d.getDay()); return d.getTime(); })();
  const week = minutesByCourse(sessions, weekFrom, Date.now() + 1);
  const name = (id: string) => (id ? courseName(courses.find((c) => c.id === id)) || "?" : t("focus.general"));
  const fmtH = (m: number) => (m >= 60 ? t("focus.hm", { h: Math.floor(m / 60), m: m % 60 }) : t("focus.m", { count: m }));
  const cells = ["bg-slate-100", "bg-emerald-200", "bg-emerald-400", "bg-emerald-600", "bg-emerald-800"];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">⏱️ {t("focus.title")}</h1>
      <div className="grid gap-4 md:grid-cols-[1fr_260px]">
        <Card className="flex flex-col items-center gap-4">
          {block && <p className="text-sm text-violet-800">📖 {block.title}</p>}
          <div className="relative h-52 w-52">
            <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90" aria-hidden>
              <circle cx="100" cy="100" r={R} className="fill-none stroke-slate-100" strokeWidth="12" />
              <circle cx="100" cy="100" r={R} className={`fill-none ${run?.phase === "rest" ? "stroke-emerald-500" : "stroke-brand-600"} transition-[stroke-dashoffset] duration-500`} strokeWidth="12" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xs text-slate-500">{run ? t(`focus.phase.${run.phase}`) : t("focus.ready")}</span>
              <span className="font-mono text-5xl font-bold tabular-nums" dir="ltr" role="timer" aria-live="off">{mm}:{ss}</span>
            </div>
          </div>
          <p className="sr-only" aria-live="polite">{run ? t(`focus.phase.${run.phase}`) : ""}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {!run && <Button onClick={start}>▶ {t("focus.start")}</Button>}
            {run?.endsAt && <Button variant="subtle" onClick={pause}>⏸ {t("focus.pause")}</Button>}
            {run && !run.endsAt && <Button onClick={resume}>▶ {t("focus.resume")}</Button>}
            {run && <Button variant="ghost" onClick={() => void stop()}>⏹ {t("focus.stop")}</Button>}
            <Button variant="ghost" aria-pressed={muted} onClick={() => { const m = !muted; setMuted(m); localStorage.setItem(MUTE_KEY, m ? "1" : "0"); }}>{muted ? "🔇" : "🔔"} <span className="sr-only">{t("focus.mute")}</span></Button>
          </div>
          {!run && typeof Notification !== "undefined" && Notification.permission === "default" && (
            <button type="button" className="text-xs text-brand-700 underline" onClick={() => void Notification.requestPermission()}>{t("focus.allowNotify")}</button>
          )}
        </Card>
        <Card className="space-y-3">
          <Field label={t("focus.mode")}>
            <Select value={preset} disabled={!!run} onChange={(e) => setPreset(e.target.value)}>
              {PRESETS.map((x) => <option key={x.id} value={x.id}>{t("focus.preset", { work: x.work, rest: x.rest })}</option>)}
              <option value="custom">{t("focus.custom")}</option>
            </Select>
          </Field>
          {preset === "custom" && (
            <div className="grid grid-cols-2 gap-2">
              <Field label={t("focus.work")}><Input type="number" min={1} max={180} disabled={!!run} value={custom.work} onChange={(e) => setCustom({ ...custom, work: Number(e.target.value) || 1 })} /></Field>
              <Field label={t("focus.rest")}><Input type="number" min={1} max={60} disabled={!!run} value={custom.rest} onChange={(e) => setCustom({ ...custom, rest: Number(e.target.value) || 1 })} /></Field>
            </div>
          )}
          <Field label={t("focus.course")}>
            <Select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              <option value="">{t("focus.general")}</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{courseName(c)}</option>)}
            </Select>
          </Field>
        </Card>
      </div>

      <Card className="space-y-3">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="font-semibold">🔥 {t("focus.streak", { count: streak(sessions) })}</h2>
          <span className="text-xs text-slate-500">🔒 {t("focus.private")}</span>
        </div>
        <div className="overflow-x-auto">
          <div className="grid w-max grid-flow-col grid-rows-7 gap-1" dir="ltr" role="img" aria-label={t("focus.heatmap")}>
            {days.map((d) => <span key={d.key} title={`${new Date(`${d.key}T12:00`).toLocaleDateString(i18n.language)}: ${fmtH(d.minutes)}`} className={`h-3.5 w-3.5 rounded-sm ${cells[level(d.minutes)]}`} />)}
          </div>
        </div>
        <h3 className="text-sm font-semibold">{t("focus.thisWeek")}</h3>
        {Object.keys(week).length === 0 ? <p className="text-sm text-slate-500">{t("focus.noneYet")}</p> : (
          <ul className="space-y-1.5 text-sm">
            {Object.entries(week).sort((a, b) => b[1] - a[1]).map(([id, m]) => {
              const max = Math.max(...Object.values(week));
              return (
                <li key={id} className="flex items-center gap-2">
                  <span className="w-40 truncate">{name(id)}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-brand-600" style={{ width: `${(m / max) * 100}%` }} /></span>
                  <span className="w-16 text-end text-xs text-slate-600">{fmtH(m)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
