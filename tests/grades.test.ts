import { describe, expect, it } from "vitest";
import { effectiveWeights, needOnExam, pct, standing, weightedAverage } from "../src/grades/calc";
import type { Grade } from "../src/db/db";

const g = (p: Partial<Grade> & { itemId: number }): Grade => ({ id: String(p.itemId), courseId: "c", name: "", itemtype: "mod", min: 0, max: 100, ...p }) as Grade;

// Course total (category 1) = HW category 30% (2 homeworks, 50/50) + quiz 10% + final exam 60%
const items: Grade[] = [
  g({ itemId: 1, itemtype: "course", iteminstance: 1 }),
  g({ itemId: 2, itemtype: "category", iteminstance: 2, categoryid: 1, weight: 0.3 }),
  g({ itemId: 3, categoryid: 2, weight: 0.5, raw: 90 }),
  g({ itemId: 4, categoryid: 2, weight: 0.5, raw: 8, max: 10 }),
  g({ itemId: 5, categoryid: 1, weight: 0.1, raw: 70 }),
  g({ itemId: 6, categoryid: 1, weight: 0.6, raw: null, name: "מבחן" }),
];

describe("grades", () => {
  it("scales scores to 0–100", () => {
    expect(pct({ raw: 8, min: 0, max: 10 })).toBe(80);
    expect(pct({ raw: null, min: 0, max: 100 })).toBeNull();
  });
  it("multiplies weights up the category tree", () => {
    const w = effectiveWeights(items);
    expect(w.get(3)).toBeCloseTo(0.15);
    expect(w.get(5)).toBeCloseTo(0.1);
    expect(w.get(6)).toBeCloseTo(0.6);
  });
  it("reports the standing so far", () => {
    const s = standing(items);
    expect(s.gradedShare).toBeCloseTo(0.4);
    expect(s.soFar).toBeCloseTo((0.15 * 90 + 0.15 * 80 + 0.1 * 70) / 0.4); // 81.25
  });
  it("computes the exam grade needed for a target", () => {
    const r = needOnExam({ items, examItemId: 6, target: 55, assumeOthers: 0 })!;
    // known = 13.5 + 12 + 7 = 32.5; 55 = 32.5 + 0.6e → e = 37.5
    expect(r.required).toBeCloseTo(37.5);
    expect(r.status).toBe("ok");
    expect(r.finalFor(37.5)).toBeCloseTo(55);
    expect(needOnExam({ items, examItemId: 6, target: 95, assumeOthers: 0 })!.status).toBe("impossible");
  });
  it("applies a protective grade (magen): the exam alone can be enough", () => {
    const r = needOnExam({ items, examItemId: 6, target: 95, assumeOthers: 0, magen: true })!;
    expect(r.required).toBe(95);
    expect(r.finalFor(95)).toBe(95);
  });
  it("accepts a typed exam weight when the exam is not in Moodle", () => {
    const noExam = items.filter((x) => x.itemId !== 6);
    const r = needOnExam({ items: noExam, examWeight: 0.6, target: 55, assumeOthers: 0 })!;
    // Moodle items cover 0.4; with the typed 0.6 the total is 1.0, same as above
    expect(r.required).toBeCloseTo(37.5);
  });
  it("averages by credits and skips courses without grade or credits", () => {
    const a = weightedAverage([{ grade: 90, credits: 4, include: true }, { grade: 70, credits: 2, include: true }, { grade: 100, credits: 0, include: true }, { grade: 40, credits: 3, include: false }, { grade: null, credits: 3, include: true }]);
    expect(a.credits).toBe(6);
    expect(a.average).toBeCloseTo((360 + 140) / 6);
  });
});
