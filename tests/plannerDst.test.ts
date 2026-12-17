import { describe, expect, it } from "vitest";
process.env.TZ = "Asia/Jerusalem";
import { atLocal, freeSlots, shiftDays } from "../src/planner/plan";

// Israel moves the clock forward on Friday 26 March 2027 at 02:00 and back on Sunday 31 October 2027 at 02:00.
const local = (t: number) => { const d = new Date(t); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`; };

describe("planner across clock changes (Asia/Jerusalem)", () => {
  it("keeps the study window at local hours on the spring change day", () => {
    const from = new Date(2027, 2, 25, 8, 0).getTime(); // Thursday morning
    const slots = freeSlots({ from, days: 2, window: { start: "18:00", end: "20:00" }, freeDays: [6], sessionMin: 50, breakMin: 10 });
    const fri = slots.filter((s) => new Date(s.start).getDate() === 26);
    expect(fri.length).toBe(2);
    expect(local(fri[0].start)).toBe("18:00");
    expect(local(fri[1].start)).toBe("19:00");
  });
  it("keeps the study window at local hours on the autumn change day", () => {
    const from = new Date(2027, 9, 30, 8, 0).getTime();
    const slots = freeSlots({ from, days: 2, window: { start: "09:00", end: "11:00" }, freeDays: [], sessionMin: 50, breakMin: 10 });
    const sun = slots.filter((s) => new Date(s.start).getDate() === 31);
    expect(sun.map((s) => local(s.start))).toEqual(["9:00", "10:00"]);
  });
  it("moves by calendar days, keeping the clock time", () => {
    const thu = new Date(2027, 9, 29, 0, 0).getTime();
    const days = Array.from({ length: 5 }, (_, i) => new Date(shiftDays(thu, i)));
    expect(days.map((d) => `${d.getDate()} ${d.getHours()}`)).toEqual(["29 0", "30 0", "31 0", "1 0", "2 0"]);
    expect(local(atLocal(new Date(2027, 2, 26), 18 * 60 + 30))).toBe("18:30");
  });
});
