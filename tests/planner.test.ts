import { describe, expect, it } from "vitest";
import { crunches, examClashes, freeSlots, hoursByDay, schedule, MS } from "../src/planner/plan";

const { H, DAY } = MS;
// Sunday 4 Jan 2026, 08:00 local time
const SUN = new Date(2026, 0, 4, 8, 0).getTime();
const at = (day: number, hh: number, mm = 0) => { const d = new Date(SUN); d.setDate(d.getDate() + day); d.setHours(hh, mm, 0, 0); return d.getTime(); };
const base = { from: SUN, days: 13, window: { start: "16:00", end: "20:00" }, freeDays: [5, 6], sessionMin: 50, breakMin: 10, bufferH: 6 };

describe("workload", () => {
  it("finds three deadlines inside 72 hours and merges overlapping windows", () => {
    const items = [{ id: "a", due: at(1, 23) }, { id: "b", due: at(2, 12) }, { id: "c", due: at(3, 9) }, { id: "d", due: at(3, 20) }, { id: "e", due: at(10, 9) }];
    const c = crunches(items);
    expect(c).toHaveLength(1);
    expect(c[0].ids).toEqual(["a", "b", "c", "d"]);
    expect(crunches([{ id: "x", due: at(1, 9) }, { id: "y", due: at(5, 9) }, { id: "z", due: at(9, 9) }])).toEqual([]);
  });
  it("flags exams less than 48 hours apart", () => {
    const items = [{ id: "e1", due: at(1, 9), kind: "exam" }, { id: "e2", due: at(2, 9), kind: "exam" }, { id: "hw", due: at(2, 10), kind: "assign" }, { id: "e3", due: at(6, 9), kind: "exam" }];
    expect(examClashes(items)).toEqual([["e1", "e2"]]);
  });
});

describe("scheduler", () => {
  it("only uses the daily window and skips Friday and Saturday", () => {
    const slots = freeSlots(base);
    expect(slots.length).toBeGreaterThan(0);
    for (const s of slots) {
      const d = new Date(s.start);
      expect([5, 6]).not.toContain(d.getDay());
      expect(d.getHours()).toBeGreaterThanOrEqual(16);
      expect(new Date(s.end).getHours() * 60 + new Date(s.end).getMinutes()).toBeLessThanOrEqual(20 * 60);
    }
    // 4 hours a day with 50+10 minute steps: four sessions a day.
    expect(slots.filter((s) => new Date(s.start).getDate() === new Date(at(0, 0)).getDate())).toHaveLength(4);
  });

  it("places sessions before the deadline minus the buffer, latest first", () => {
    const r = schedule([{ id: "hw", title: "HW", due: at(3, 12), hoursLeft: 2.5 }], base);
    expect(r.short).toEqual([]);
    expect(r.blocks).toHaveLength(3); // 2.5h in 50-minute sessions
    for (const b of r.blocks) expect(b.end).toBeLessThanOrEqual(at(3, 12) - 6 * H);
    // Latest possible: all on Tuesday evening (day 2).
    expect(new Set(r.blocks.map((b) => new Date(b.start).getDate()))).toEqual(new Set([new Date(at(2, 0)).getDate()]));
  });

  it("gives earlier deadlines their slots first and reports what does not fit", () => {
    const r = schedule([
      { id: "late", title: "Late", due: at(9, 12), hoursLeft: 2 },
      { id: "soon", title: "Soon", due: at(1, 12), hoursLeft: 10 },
    ], base);
    const soon = r.blocks.filter((b) => b.taskId === "soon");
    expect(soon.length).toBe(4); // only Sunday evening fits before Monday 06:00
    expect(r.short).toEqual([{ taskId: "soon", hours: 6.7 }]);
    expect(r.blocks.filter((b) => b.taskId === "late")).toHaveLength(3);
  });

  it("works around classes and existing blocks", () => {
    const busy = [{ start: at(2, 16), end: at(2, 20) }];
    const r = schedule([{ id: "hw", title: "HW", due: at(3, 12), hoursLeft: 1 }], { ...base, busy });
    expect(r.blocks).toHaveLength(2);
    for (const b of r.blocks) expect(b.end <= busy[0].start || b.start >= busy[0].end).toBe(true);
  });

  it("totals hours per day", () => {
    const h = hoursByDay([{ start: at(0, 16), end: at(0, 17) }, { start: at(0, 18), end: at(0, 18, 30) }, { start: at(1, 16), end: at(1, 17) }]);
    expect(Object.values(h)).toEqual([1.5, 1]);
  });
});
void DAY;
