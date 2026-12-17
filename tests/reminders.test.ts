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

import { decodeEntities } from "../src/reminders";
describe("deadline list, real Moodle shapes", () => {
  const c = { id: "c", accountId: "a", moodleId: 1, shortname: "X", fullname: "אותות אקראיים", courseHash: "h", role: "student", lastSync: 0 } as Course;
  it("decodes HTML entities, also when encoded twice", () => {
    expect(decodeEntities("יש להגיש את &#39;הגשת תרגיל 5&#39;")).toBe("יש להגיש את 'הגשת תרגיל 5'");
    expect(decodeEntities("Dry HW4&amp;#39;s")).toBe("Dry HW4's");
  });
  it("shows an assignment once, matched by its link or due time when the event has no instance", () => {
    const a = { id: "a1", courseId: "c", assignId: 5, cmid: 900, name: "הגשת תרגיל 5", intro: "", duedate: 5000 } as Assignment;
    const byLink = { id: "e1", courseId: "c", name: "יש להגיש את &#39;הגשת תרגיל 5&#39;", due: 5000, modulename: "assign", url: "https://m/mod/assign/view.php?id=900" } as Deadline;
    const byTime = { id: "e2", courseId: "c", name: "Due", due: 5000, modulename: "assign" } as Deadline;
    const out = mergeDeadlines([a], [byLink, byTime], [c], 0, 10_000);
    expect(out.map((i) => i.name)).toEqual(["הגשת תרגיל 5"]);
  });
  it("does not bring back a submitted assignment through its calendar event", () => {
    const a = { id: "a1", courseId: "c", assignId: 5, cmid: 900, name: "HW", intro: "", duedate: 5000, submissionStatus: "submitted" } as Assignment;
    const ev = { id: "e1", courseId: "c", name: "HW is due", due: 5000, modulename: "assign", instance: 5 } as Deadline;
    expect(mergeDeadlines([a], [ev], [c], 0, 10_000)).toEqual([]);
  });
  it("keeps quizzes and other activities", () => {
    const q = { id: "e3", courseId: "c", name: "בוחן &quot;אמצע&quot;", due: 6000, modulename: "quiz", instance: 2 } as Deadline;
    expect(mergeDeadlines([], [q], [c], 0, 10_000)[0].name).toBe('בוחן "אמצע"');
  });
});

describe("calendar as the source of truth", () => {
  const c = { id: "c", accountId: "a", moodleId: 1, shortname: "X", fullname: "X", courseHash: "h", role: "student", lastSync: 0 } as Course;
  const open = { id: "a1", courseId: "c", assignId: 5, cmid: 900, name: "HW5", intro: "", duedate: 5000 } as Assignment;
  const done = { id: "a2", courseId: "c", assignId: 6, cmid: 901, name: "HW6", intro: "", duedate: 6000 } as Assignment;
  const ev = { id: "e1", courseId: "c", name: "HW5 is due", due: 5000, modulename: "assign", instance: 5 } as Deadline;
  it("hides assignments the calendar no longer lists (already submitted)", () => {
    expect(mergeDeadlines([open, done], [ev], [c], 0, 10_000, true).map((i) => i.name)).toEqual(["HW5"]);
  });
  it("keeps every assignment when the calendar could not be read", () => {
    expect(mergeDeadlines([open, done], [], [c], 0, 10_000, false).map((i) => i.name)).toEqual(["HW5", "HW6"]);
  });
});

import { calendarFeedUrl, googleSubscribeUrl, webcalUrl } from "../src/moodle/calendarFeed";
describe("live calendar subscription", () => {
  it("builds Moodle's export address and the subscribe links", () => {
    const feed = calendarFeedUrl("https://moodle26.technion.ac.il/", 42, "abc123");
    expect(feed).toBe("https://moodle26.technion.ac.il/calendar/export_execute.php?userid=42&authtoken=abc123&preset_what=all&preset_time=recentupcoming");
    expect(webcalUrl(feed).startsWith("webcal://moodle26.technion.ac.il/calendar/export_execute.php?")).toBe(true);
    expect(googleSubscribeUrl(feed)).toContain("cid=webcal%3A%2F%2Fmoodle26.technion.ac.il");
  });
});

import { applyOverrides } from "../src/reminders";

describe("personal extensions and miluim", () => {
  const base: DueItem[] = [
    { id: "x1", courseId: "c", courseName: "C", name: "תרגיל 1", due: 1000, kind: "assign", url: "#" },
    { id: "x2", courseId: "c", courseName: "C", name: "תרגיל 2", due: 2000, kind: "assign", url: "#" },
  ];
  it("uses the personal date everywhere: order, window, and the original date kept", () => {
    const out = applyOverrides(base, { x1: { customDue: 5000, originalDue: 1000, reason: "miluim", updatedAt: 1 } }, 0, 10_000);
    expect(out.map((i) => i.id)).toEqual(["x2", "x1"]);
    expect(out[1].originalDue).toBe(1000);
    expect(out[1].overrideReason).toBe("miluim");
  });
  it("moves an item into or out of the window", () => {
    expect(applyOverrides(base, { x2: { customDue: 50_000, originalDue: 2000, reason: "extension", updatedAt: 1 } }, 0, 10_000).map((i) => i.id)).toEqual(["x1"]);
  });
  it("the calendar file uses the personal date, a stable ID, and mentions the original date", () => {
    const [moved] = applyOverrides([base[0]], { x1: { customDue: 1_800_000_000, originalDue: 1_799_000_000, reason: "miluim", updatedAt: 1 } });
    const ics = buildIcs([moved], [24], "https://x.test/", { prefix: "📌", moved: "Moodle" }, 1_700_000_000);
    expect(ics).toContain("DTEND:20270115T080000Z");
    expect(ics).toContain("UID:havruta-x1@havruta-app.github.io");
    expect(ics.replace(/\r\n /g, "")).toMatch(/Moodle: 1970-01-01 00:16 UTC/);
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});
