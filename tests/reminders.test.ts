import { describe, expect, it } from "vitest";
import { buildIcs, dueReminder, foldLine, mergeDeadlines, type DueItem } from "../src/reminders";
import type { Assignment, Course, Deadline } from "../src/db/db";

const course = (id: string, role: Course["role"] = "student") => ({ id, accountId: "a", moodleId: 1, shortname: "X", fullname: `קורס ${id}`, courseHash: "h", role, lastSync: 0 }) as Course;
const assign = (p: Partial<Assignment>) => ({ id: "as1", courseId: "c1", assignId: 9, cmid: 90, name: "תרגיל 3", intro: "", duedate: 2000, ...p }) as Assignment;
const event = (p: Partial<Deadline>) => ({ id: "ev1", courseId: "c1", name: "בוחן 1", due: 3000, modulename: "quiz", instance: 4, ...p }) as Deadline;

describe("mergeDeadlines", () => {
  it("joins assignments and calendar events without listing an assignment twice", () => {
    const out = mergeDeadlines([assign({})], [event({}), event({ id: "ev2", name: "תרגיל 3 is due", modulename: "assign", instance: 9, due: 2000 })], [course("c1")], 0, 10_000);
    expect(out.map((i) => i.name)).toEqual(["תרגיל 3", "בוחן 1"]);
    expect(out[1].kind).toBe("quiz");
  });
  it("skips submitted work, courses I teach, and dates outside the window", () => {
    const out = mergeDeadlines(
      [assign({ submissionStatus: "submitted" }), assign({ id: "as2", courseId: "c2", assignId: 1 }), assign({ id: "as3", assignId: 2, duedate: 99_999 })],
      [event({ courseId: "c2" })],
      [course("c1"), course("c2", "staff")], 0, 10_000,
    );
    expect(out).toEqual([]);
  });
});

describe("dueReminder", () => {
  const item = { id: "x", due: 100 * 3600 } as DueItem;
  it("waits until the first offset is reached", () => {
    expect(dueReminder(item, [72, 24], 100 * 3600 - 80 * 3600, new Set())).toBeNull();
  });
  it("collapses reminders missed while closed into one, for the closest offset", () => {
    const r = dueReminder(item, [72, 24, 6], 100 * 3600 - 5 * 3600, new Set());
    expect(r).toEqual({ offset: 6, markSent: [6, 24, 72] });
  });
  it("does not repeat a sent reminder, and fires the next one later", () => {
    expect(dueReminder(item, [72, 24], 100 * 3600 - 30 * 3600, new Set([72]))).toBeNull();
    expect(dueReminder(item, [72, 24], 100 * 3600 - 20 * 3600, new Set([72]))?.offset).toBe(24);
  });
  it("stays quiet after the deadline", () => {
    expect(dueReminder(item, [24], 101 * 3600, new Set())).toBeNull();
  });
});

describe("calendar export", () => {
  it("folds long Hebrew lines at 75 bytes without splitting letters", () => {
    const folded = foldLine(`SUMMARY:${"א".repeat(80)}`);
    for (const line of folded.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe(`SUMMARY:${"א".repeat(80)}`);
  });
  it("writes one event per deadline with an alarm per offset", () => {
    const ics = buildIcs([{ id: "a:event:1", courseId: "c", courseName: "חדו\"א, 1", name: "בוחן; פרק 2", due: 1_800_000_000, kind: "quiz", url: "#/course/c" }], [24, 1], "https://x.test/havruta/", { prefix: "📌" }, 1_700_000_000);
    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("DTEND:20270115T080000Z");
    expect(ics).toContain(String.raw`SUMMARY:📌 בוחן\; פרק 2`);
    expect(ics).toContain("חדו\"א\\, 1");
    expect(ics.match(/BEGIN:VALARM/g)?.length).toBe(2);
    expect(ics).toContain("TRIGGER:-PT24H");
  });
});
