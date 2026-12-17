import { describe, expect, it } from "vitest";
import { dayKey, heatmap, level, minutesByCourse, streak } from "../src/planner/focus";

const NOW = new Date(2026, 2, 10, 15, 0).getTime(); // 10 Mar 2026, 15:00
const daysAgo = (n: number, h = 10) => { const d = new Date(NOW); d.setDate(d.getDate() - n); d.setHours(h, 0, 0, 0); return d.getTime(); };

describe("focus statistics", () => {
  it("counts a streak from today, or from yesterday before today's first session", () => {
    const s = [0, 1, 2, 4].map((n) => ({ start: daysAgo(n), minutes: 25 }));
    expect(streak(s, NOW)).toBe(3);
    expect(streak(s.filter((x) => x.start !== daysAgo(0)), NOW)).toBe(2);
    expect(streak([], NOW)).toBe(0);
  });
  it("builds 90 days ending today, summing several sessions a day", () => {
    const h = heatmap([{ start: daysAgo(0, 9), minutes: 25 }, { start: daysAgo(0, 20), minutes: 50 }, { start: daysAgo(89), minutes: 10 }, { start: daysAgo(90), minutes: 99 }], 90, NOW);
    expect(h).toHaveLength(90);
    expect(h[89]).toEqual({ key: dayKey(NOW), minutes: 75 });
    expect(h[0].minutes).toBe(10);
    expect(h.reduce((a, x) => a + x.minutes, 0)).toBe(85);
  });
  it("sums minutes per course inside a week", () => {
    const s = [{ start: daysAgo(1), minutes: 50, courseId: "a" }, { start: daysAgo(2), minutes: 25, courseId: "a" }, { start: daysAgo(3), minutes: 30 }, { start: daysAgo(9), minutes: 90, courseId: "a" }];
    expect(minutesByCourse(s, daysAgo(6, 0), NOW)).toEqual({ a: 75, "": 30 });
  });
  it("maps minutes to five colour steps", () => {
    expect([0, 10, 45, 120, 300].map(level)).toEqual([0, 1, 2, 3, 4]);
  });
});
