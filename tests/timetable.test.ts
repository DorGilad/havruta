import { describe, expect, it } from "vitest";
import { hourRange, layoutDay, matchCourse, parseIcs, slotId, weekStart } from "../src/calendar/timetable";

const courses = [
  { id: "a:1", shortname: "02340218", fullname: "מבני נתונים 1 - 02340218" },
  { id: "a:2", shortname: "MATH-104", fullname: "חדו\"א 1מ" },
];

describe("timetable", () => {
  it("reads weekly RRULE events and folds one-per-meeting exports", () => {
    const ics = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT", "SUMMARY:234218 - מבני נתונים 1 - הרצאה", "DTSTART;TZID=Asia/Jerusalem:20261025T103000", "DTEND;TZID=Asia/Jerusalem:20261025T123000",
      "RRULE:FREQ=WEEKLY;UNTIL=20270201T000000Z;BYDAY=SU,TU", "LOCATION:טאוב 2\\, חדר 1", "END:VEVENT",
      // the same tutorial listed twice (two weeks) becomes one weekly class
      "BEGIN:VEVENT", "SUMMARY:חדו\"א 1מ תרגול", "DTSTART:20261026T140000", "DTEND:20261026T153000", "END:VEVENT",
      "BEGIN:VEVENT", "SUMMARY:חדו\"א 1מ תרגול", "DTSTART:20261102T140000", "DTEND:20261102T153000", "END:VEVENT",
      "BEGIN:VEVENT", "SUMMARY:broken", "DTSTART:20261102", "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const slots = parseIcs(ics, courses);
    expect(slots).toHaveLength(3);
    const lec = slots.filter((s) => s.kind === "lecture");
    expect(lec.map((s) => s.day).sort()).toEqual([0, 2]);
    expect(lec[0]).toMatchObject({ start: "10:30", end: "12:30", location: "טאוב 2, חדר 1", courseId: "a:1" });
    const tut = slots.find((s) => s.kind === "tutorial")!;
    expect(tut).toMatchObject({ day: 1, start: "14:00", end: "15:30", courseId: "a:2" });
  });

  it("matches courses by number with or without leading zeros", () => {
    expect(matchCourse("234218 הרצאה", courses)).toBe("a:1");
    expect(matchCourse("פיזיקה 1", courses)).toBeUndefined();
  });

  it("puts overlapping classes side by side", () => {
    const l = layoutDay([{ start: "10:00", end: "12:00" }, { start: "11:00", end: "13:00" }, { start: "14:00", end: "15:00" }]);
    expect(l.map((x) => [x.col, x.cols])).toEqual([[0, 2], [1, 2], [0, 1]]);
  });

  it("stretches the hour range and keeps ids stable", () => {
    expect(hourRange([{ start: "07:30", end: "20:15" }])).toEqual({ from: 7, to: 21 });
    expect(hourRange([])).toEqual({ from: 8, to: 18 });
    const s = { title: "x", day: 1, start: "10:00", end: "11:00" };
    expect(slotId(s)).toBe(slotId({ ...s }));
    expect(weekStart(new Date(2026, 11, 16)).getDay()).toBe(0);
  });
});
