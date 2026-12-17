/**
 * Study planning, all pure functions (tested in tests/planner.test.ts):
 * - workload(): stretches with many deadlines close together, and exams too close to each other;
 * - schedule(): a greedy backward scheduler that places study sessions before each deadline,
 *   inside the hours the student said are free, around classes and existing blocks.
 * Times are epoch milliseconds in the browser's local time zone.
 */
const H = 3_600_000;
const DAY = 24 * H;

export interface DueLike { id: string; due: number /* ms */; kind?: string; name?: string }

export interface Crunch { start: number; end: number; ids: string[] }

/** Windows of `windowH` hours that hold at least `threshold` deadlines (merged when they overlap). */
export function crunches(items: DueLike[], threshold = 3, windowH = 72): Crunch[] {
  const sorted = [...items].sort((a, b) => a.due - b.due);
  const out: Crunch[] = [];
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1].due - sorted[i].due <= windowH * H) j++;
    if (j - i + 1 >= threshold) {
      const c = { start: sorted[i].due, end: sorted[j].due, ids: sorted.slice(i, j + 1).map((x) => x.id) };
      const last = out[out.length - 1];
      if (last && c.start <= last.end) { last.end = Math.max(last.end, c.end); last.ids = [...new Set([...last.ids, ...c.ids])]; }
      else out.push(c);
    }
  }
  return out;
}

/** Pairs of exams less than `gapH` hours apart. */
export function examClashes(items: DueLike[], gapH = 48): [string, string][] {
  const exams = items.filter((x) => x.kind === "exam" || x.kind === "quiz").sort((a, b) => a.due - b.due);
  const out: [string, string][] = [];
  for (let i = 0; i + 1 < exams.length; i++) if (exams[i + 1].due - exams[i].due < gapH * H) out.push([exams[i].id, exams[i + 1].id]);
  return out;
}

export interface Task { id: string; title: string; due: number; hoursLeft: number; courseId?: string }
export interface Busy { start: number; end: number }
export interface PlanOptions {
  from: number;               // plan from this moment on
  days: number;               // how far ahead
  window: { start: string; end: string }; // daily free hours, "HH:MM"
  freeDays: number[];         // weekdays with no study (0 = Sunday … 6 = Saturday)
  sessionMin: number;         // length of one session
  breakMin?: number;          // gap kept between sessions
  bufferH?: number;           // finish this many hours before the deadline
  busy?: Busy[];              // classes and existing blocks
}
export interface Planned { taskId: string; title: string; courseId?: string; start: number; end: number }
export interface PlanResult { blocks: Planned[]; short: { taskId: string; hours: number }[] }

const minutes = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const dayStart = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** A local clock time (minutes after midnight) on the date of `day`. Not midnight + minutes, so days when the clock changes stay right. */
export function atLocal(day: Date | number, min: number): number {
  const x = new Date(day); x.setHours(Math.floor(min / 60), min % 60, 0, 0); return x.getTime();
}
/** The same local clock time `n` calendar days later (a day is not always 24 hours). */
export function shiftDays(t: number, n: number): number {
  const x = new Date(t); x.setDate(x.getDate() + n); return x.getTime();
}
const overlaps = (a: Busy, b: Busy) => a.start < b.end && b.start < a.end;

/** Every free session slot in the planning range, earliest first. */
export function freeSlots(o: PlanOptions): Busy[] {
  const slots: Busy[] = [];
  const len = o.sessionMin * 60_000;
  const step = len + (o.breakMin ?? 10) * 60_000;
  const ws = minutes(o.window.start), we = minutes(o.window.end);
  for (let d = 0; d <= o.days; d++) {
    const base = new Date(dayStart(o.from));
    base.setDate(base.getDate() + d);
    if (o.freeDays.includes(base.getDay())) continue;
    const open = atLocal(base, ws), close = atLocal(base, we);
    for (let s = open; s + len <= close; s += step) {
      const slot = { start: s, end: s + len };
      if (slot.start < o.from) continue;
      if ((o.busy ?? []).some((b) => overlaps(b, slot))) continue;
      slots.push(slot);
    }
  }
  return slots;
}

/**
 * Greedy backward: tasks in order of deadline; each takes the latest free slots before
 * (deadline − buffer), so work sits close to when it is needed and earlier slots stay open for
 * tasks due sooner. Whatever does not fit is reported in `short`, never silently dropped.
 */
export function schedule(tasks: Task[], o: PlanOptions): PlanResult {
  const free = freeSlots(o);
  const taken = new Set<number>();
  const blocks: Planned[] = [];
  const short: PlanResult["short"] = [];
  const sessionH = o.sessionMin / 60;
  const ordered = [...tasks].filter((t) => t.hoursLeft > 0).sort((a, b) => a.due - b.due);
  for (const t of ordered) {
    let need = Math.ceil(t.hoursLeft / sessionH - 1e-9);
    const latest = t.due - (o.bufferH ?? 6) * H;
    for (let i = free.length - 1; i >= 0 && need > 0; i--) {
      if (taken.has(i) || free[i].end > latest) continue;
      taken.add(i);
      blocks.push({ taskId: t.id, title: t.title, courseId: t.courseId, start: free[i].start, end: free[i].end });
      need--;
    }
    if (need > 0) short.push({ taskId: t.id, hours: Math.round(need * sessionH * 10) / 10 });
  }
  return { blocks: blocks.sort((a, b) => a.start - b.start), short };
}

/** The weekly hours a plan asks for, per day (local date key "YYYY-MM-DD"). */
export function hoursByDay(blocks: Busy[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const b of blocks) {
    const d = new Date(b.start);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    out[k] = (out[k] ?? 0) + (b.end - b.start) / H;
  }
  return out;
}

export const MS = { H, DAY };
