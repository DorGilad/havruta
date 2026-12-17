/** Past exams and reconstructions: the details a student filters by, and checks on what arrives from relays. */

export const SEMESTERS = ["a", "b", "summer"] as const;
export const MOEDS = ["a", "b", "c", "special"] as const;
export const EXAM_KINDS = ["official", "reconstruction", "midterm", "solution"] as const;

export interface ExamMeta {
  year: number;
  semester: (typeof SEMESTERS)[number];
  moed: (typeof MOEDS)[number];
  examKind: (typeof EXAM_KINDS)[number];
  lecturer?: string;
  hasOfficialSolution: boolean;
  /** How many questions the exam has, for per-question discussion. */
  questions?: number;
}

const pick = <T extends readonly string[]>(list: T, v: unknown): T[number] | null => (list.includes(v as string) ? (v as T[number]) : null);

/** Validate exam details from a post (they come from other people's clients). */
export function cleanExam(raw: unknown, nowYear = new Date().getFullYear()): ExamMeta | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const year = Number(o.year);
  const semester = pick(SEMESTERS, o.semester), moed = pick(MOEDS, o.moed), examKind = pick(EXAM_KINDS, o.examKind);
  if (!Number.isInteger(year) || year < 1990 || year > nowYear + 1 || !semester || !moed || !examKind) return undefined;
  const q = Number(o.questions);
  return {
    year, semester, moed, examKind,
    lecturer: typeof o.lecturer === "string" && o.lecturer.trim() ? o.lecturer.trim().slice(0, 80) : undefined,
    hasOfficialSolution: o.hasOfficialSolution === true,
    questions: Number.isInteger(q) && q >= 1 && q <= 30 ? q : undefined,
  };
}

/** Question number a reply discusses (1..30), or undefined for a general reply. */
export function cleanQuestionNo(v: unknown): number | undefined {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 30 ? n : undefined;
}

export interface ExamFilter { year?: number; semester?: ExamMeta["semester"]; moed?: ExamMeta["moed"]; examKind?: ExamMeta["examKind"]; staffVerified?: boolean }

export function matchesExam(meta: ExamMeta | undefined, f: ExamFilter, verified = false): boolean {
  if (!meta) return false;
  if (f.year && meta.year !== f.year) return false;
  if (f.semester && meta.semester !== f.semester) return false;
  if (f.moed && meta.moed !== f.moed) return false;
  if (f.examKind && meta.examKind !== f.examKind) return false;
  if (f.staffVerified && !verified) return false;
  return true;
}

/** Newest first: year, then semester (summer after b after a), then sitting. */
export function compareExams(a: ExamMeta, b: ExamMeta): number {
  return b.year - a.year || SEMESTERS.indexOf(b.semester) - SEMESTERS.indexOf(a.semester) || MOEDS.indexOf(a.moed) - MOEDS.indexOf(b.moed);
}

/** Replies grouped by question: general replies under 0. */
export function byQuestion<T extends { questionNo?: number }>(replies: T[]): [number, T[]][] {
  const m = new Map<number, T[]>();
  for (const r of replies) m.set(r.questionNo ?? 0, [...(m.get(r.questionNo ?? 0) ?? []), r]);
  return [...m].sort((a, b) => a[0] - b[0]);
}
