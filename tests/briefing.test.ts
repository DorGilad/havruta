import { describe, expect, it } from "vitest";
import { agendaRows, daysUntil, urgency } from "../src/components/Briefing";
import { defaultLook, GROUP_COLORS, lookOf } from "../src/social/groupLook";
import type { ClassSlot } from "../src/db/db";
import type { DueItem } from "../src/reminders";

const at = (d: Date, h: number, m = 0) => { const x = new Date(d); x.setHours(h, m, 0, 0); return Math.floor(x.getTime() / 1000); };
const now = new Date(2026, 11, 17, 9, 0); // Thursday morning
const plus = (days: number) => { const d = new Date(now); d.setDate(d.getDate() + days); return d; };

describe("urgency pills", () => {
  it("counts calendar days, not 24-hour blocks", () => {
    expect(daysUntil(at(now, 23, 30), now)).toBe(0);
    expect(daysUntil(at(plus(1), 0, 30), now)).toBe(1); // 15 hours away, but tomorrow
    expect(daysUntil(at(plus(5), 12), now)).toBe(5);
  });
  it("is rose today, amber up to three days, quiet after", () => {
    expect(urgency(at(now, 18), now)).toMatchObject({ key: "today", tone: "pill-urgent" });
    expect(urgency(at(plus(1), 18), now)).toMatchObject({ key: "tomorrow", tone: "pill-warn" });
    expect(urgency(at(plus(3), 18), now)).toMatchObject({ key: "days", days: 3, tone: "pill-warn" });
    expect(urgency(at(plus(6), 18), now)).toMatchObject({ key: "days", days: 6, tone: "pill-quiet" });
  });
});

describe("today's agenda", () => {
  const t = (k: string) => k;
  const cls = (over: Partial<ClassSlot>): ClassSlot => ({ id: "c", title: "Lecture", day: now.getDay(), start: "10:30", end: "12:30", kind: "lecture", source: "manual", updatedAt: 0, ...over });
  const due = (over: Partial<DueItem>): DueItem => ({ id: "x", courseId: "a:1", courseName: "DS", name: "HW", due: at(now, 23, 59), kind: "assign", url: "#", ...over });

  it("mixes weekly classes, Moodle deadlines and personal items, in time order", () => {
    const rows = agendaRows(now, [cls({ id: "c1", courseId: "a:1" }), cls({ id: "c2", day: (now.getDay() + 1) % 7 })], [
      due({ id: "m1" }),
      due({ id: "p1", name: "Meeting", due: at(now, 13), personal: { id: "p1", kind: "meeting", end: at(now, 14), done: false } }),
      due({ id: "p2", name: "Print", due: at(now, 9), personal: { id: "p2", kind: "task", allDay: true, done: true } }),
      due({ id: "tomorrow", due: at(plus(1), 10) }),
    ], new Map([["a:1", "Data Structures"]]), () => false, "en", t);
    expect(rows.map((r) => r.key)).toEqual(["p2", "c:c1", "p1", "m1"]);
    expect(rows[1].title).toBe("Data Structures"); // the course's own (renamed) name
    expect(rows[0].time).toBe("pitem.allDay");
    expect(rows[0].personal).toEqual({ id: "p2", done: true });
    expect(rows[3].time.startsWith("brief.until")).toBe(true);
  });
  it("leaves out classes of hidden courses and deleted classes", () => {
    const rows = agendaRows(now, [cls({ id: "h", courseId: "a:2" }), cls({ id: "d", deleted: true })], [], new Map(), (id) => id === "a:2", "en", t);
    expect(rows).toEqual([]);
  });
});

describe("group looks", () => {
  it("gives every group a stable colour even when none was chosen", () => {
    expect(defaultLook("abc")).toEqual(defaultLook("abc"));
    expect(lookOf("abc", {}).color).toBe(GROUP_COLORS[defaultLook("abc").color]);
    expect(lookOf("abc", { abc: { color: 3, icon: 2 } })).toMatchObject({ color: GROUP_COLORS[3], icon: "🧠" });
  });
});
