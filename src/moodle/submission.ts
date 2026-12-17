/**
 * An assignment's submission state, from mod_assign_get_submission_status.
 * "graded" counts as done even when Moodle never saw a file (paper or offline submissions).
 */
export type SubmissionResp = {
  lastattempt?: {
    submission?: { status?: string };
    teamsubmission?: { status?: string };
    gradingstatus?: string;
  };
  feedback?: { grade?: { grade?: string | number | null } | null; gradefordisplay?: string };
};

export function submissionState(r: SubmissionResp | null | undefined): string | undefined {
  const la = r?.lastattempt;
  const own = la?.submission?.status, team = la?.teamsubmission?.status;
  if (own === "submitted" || team === "submitted") return "submitted";
  if (la?.gradingstatus === "graded" || (r?.feedback?.grade?.grade != null && r.feedback.grade.grade !== "")) return "graded";
  return own ?? team ?? undefined;
}

/** Submitted, or graded: nothing left for the student to do. */
export const isDone = (status?: string) => status === "submitted" || status === "graded";

/** Which assignments to ask about: not already done, recent or upcoming first, at most `max`. */
export function toCheck<T extends { duedate: number; submissionStatus?: string }>(list: T[], nowSec: number, max = 60): T[] {
  const win = (a: T) => !a.duedate || (a.duedate > nowSec - 60 * 86400 && a.duedate < nowSec + 180 * 86400);
  return list.filter((a) => !isDone(a.submissionStatus) && win(a))
    .sort((a, b) => Math.abs((a.duedate || nowSec + 1e7) - nowSec) - Math.abs((b.duedate || nowSec + 1e7) - nowSec))
    .slice(0, max);
}

/** Run tasks a few at a time. */
export async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}
