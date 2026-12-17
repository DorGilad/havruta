/** Focus timer statistics, pure (tests/focus.test.ts). Everything here is computed on the device. */
export interface SessionLike { start: number; minutes: number; courseId?: string }

export const PRESETS = [
  { id: "25", work: 25, rest: 5 },
  { id: "50", work: 50, rest: 10 },
  { id: "90", work: 90, rest: 20 },
] as const;

export function dayKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Minutes studied per day for the last `days` days, oldest first (today last). */
export function heatmap(sessions: SessionLike[], days = 90, now = Date.now()): { key: string; minutes: number }[] {
  const per = new Map<string, number>();
  for (const s of sessions) per.set(dayKey(s.start), (per.get(dayKey(s.start)) ?? 0) + s.minutes);
  const out: { key: string; minutes: number }[] = [];
  const d = new Date(now); d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - (days - 1));
  for (let i = 0; i < days; i++) { out.push({ key: dayKey(d.getTime()), minutes: per.get(dayKey(d.getTime())) ?? 0 }); d.setDate(d.getDate() + 1); }
  return out;
}

/** Days in a row with any study, counting back from today (or from yesterday, so the streak survives until tonight). */
export function streak(sessions: SessionLike[], now = Date.now()): number {
  const days = new Set(sessions.filter((s) => s.minutes > 0).map((s) => dayKey(s.start)));
  const d = new Date(now); d.setHours(12, 0, 0, 0);
  if (!days.has(dayKey(d.getTime()))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(d.getTime()))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/** Minutes per course in [from, to). Sessions without a course go under "". */
export function minutesByCourse(sessions: SessionLike[], from: number, to: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sessions) if (s.start >= from && s.start < to) out[s.courseId ?? ""] = (out[s.courseId ?? ""] ?? 0) + s.minutes;
  return out;
}

/** Colour step 0–4 for a heatmap cell. */
export const level = (m: number) => (m <= 0 ? 0 : m < 30 ? 1 : m < 90 ? 2 : m < 180 ? 3 : 4);
