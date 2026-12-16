/** Grade arithmetic on Moodle grade report rows. Pure functions, no I/O. */
import type { Grade } from "../db/db";

export const isLeaf = (g: Grade) => g.itemtype === "mod" || g.itemtype === "manual";

/** Score on a 0–100 scale, or null when there is no grade. */
export function pct(g: Pick<Grade, "raw" | "min" | "max">): number | null {
  if (g.raw === null || g.raw === undefined || g.max <= g.min) return null;
  return ((g.raw - g.min) / (g.max - g.min)) * 100;
}

/**
 * Each item's share of the course total. Moodle reports weightraw relative to the parent category,
 * so the share is the product of weights up the category tree (the course category counts as 1).
 */
export function effectiveWeights(items: Grade[]): Map<number, number> {
  const out = new Map<number, number>();
  const courseItem = items.find((g) => g.itemtype === "course");
  const catItem = new Map(items.filter((g) => g.itemtype === "category" && g.iteminstance !== undefined).map((g) => [g.iteminstance!, g]));
  const top = courseItem?.iteminstance;
  const catShare = (catId: number | undefined, depth = 0): number | null => {
    if (catId === undefined || catId === top || depth > 20) return 1;
    const c = catItem.get(catId);
    if (!c) return 1;
    if (c.weight === undefined) return null;
    const up = catShare(c.categoryid, depth + 1);
    return up === null ? null : c.weight * up;
  };
  for (const g of items) {
    if (!isLeaf(g) || g.weight === undefined) continue;
    const up = catShare(g.categoryid);
    if (up !== null) out.set(g.itemId, g.weight * up);
  }
  return out;
}

export interface Standing {
  /** Weighted average of what is graded so far, 0–100 (null if nothing graded). */
  soFar: number | null;
  /** Share of the course already graded, 0–1. */
  gradedShare: number;
  /** Moodle's own course total, 0–100, when it shows one. */
  moodleTotal: number | null;
}

export function standing(items: Grade[]): Standing {
  const w = effectiveWeights(items);
  let sum = 0, share = 0;
  for (const g of items) {
    const p = pct(g), wt = w.get(g.itemId);
    if (p === null || !wt) continue;
    sum += wt * p; share += wt;
  }
  const total = items.find((g) => g.itemtype === "course");
  return { soFar: share > 0 ? sum / share : null, gradedShare: share, moodleTotal: total ? pct(total) : null };
}

export interface NeedInput {
  items: Grade[];
  /** The exam: an ungraded item from the report, or a weight (0–1) typed by the user. */
  examItemId?: number;
  examWeight?: number;
  target: number;
  /** What to assume for other items that are not graded yet (0–100). */
  assumeOthers: number;
  /** Protective grade: the final is the better of the weighted grade and the exam alone. */
  magen?: boolean;
}

export interface NeedResult {
  required: number; // exam grade needed, may be ≤0 or >100
  status: "done" | "ok" | "impossible";
  finalFor: (exam: number) => number;
  examWeight: number;
}

export function needOnExam(i: NeedInput): NeedResult | null {
  const w = effectiveWeights(i.items);
  const examW = i.examItemId !== undefined ? w.get(i.examItemId) ?? 0 : i.examWeight ?? 0;
  if (examW <= 0) return null;
  let known = 0, total = examW;
  for (const g of i.items) {
    if (!isLeaf(g) || g.itemId === i.examItemId) continue;
    const wt = w.get(g.itemId);
    if (!wt) continue;
    const p = pct(g);
    known += wt * (p ?? i.assumeOthers);
    total += wt;
  }
  // When the user types an exam weight on top of Moodle's items, the weights no longer sum to 1: scale back.
  const finalFor = (e: number) => {
    const weighted = (known + examW * e) / total;
    return i.magen ? Math.max(weighted, e) : weighted;
  };
  let required = (i.target * total - known) / examW;
  if (i.magen) required = Math.min(required, i.target);
  return { required, examWeight: examW / total, finalFor, status: required <= 0 ? "done" : required > 100 ? "impossible" : "ok" };
}

/** Weighted average by credits (נקודות זכות). Courses without a grade or credits are left out. */
export function weightedAverage(rows: { grade: number | null; credits: number; include: boolean }[]) {
  let sum = 0, credits = 0;
  for (const r of rows) {
    if (!r.include || r.grade === null || !(r.credits > 0)) continue;
    sum += r.grade * r.credits; credits += r.credits;
  }
  return { average: credits ? sum / credits : null, credits };
}
