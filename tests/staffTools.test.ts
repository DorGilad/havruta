import { describe, expect, it } from "vitest";
import { scrubPII, splitQuestions } from "../src/staff/pii";
import { parseGradeColumn, quantile, summarize, toPercent } from "../src/staff/stats";
import { makeSlots, officeHoursIcs } from "../src/staff/officeHours";

describe("PII scrubber", () => {
  it("removes emails, phones, ID numbers and long numbers", () => {
    const r = scrubPII("כתבתי ל-noa.cohen@campus.technion.ac.il, טלפון 054-123-4567 או +972 52 765 4321, ת״ז 123456782, סטודנט 3123456. ציון 87 בתרגיל 3.");
    expect(r.text).not.toMatch(/noa|054|765|123456782|3123456/);
    expect(r.text).toContain("ציון 87 בתרגיל 3");
    expect(r.counts).toMatchObject({ email: 1, phone: 2, id: 1, number: 1 });
  });

  it("removes participants' names, with Hebrew prefixes and niqqud, and keeps other words", () => {
    const r = scrubPII("שאלה מנועה כהן: למה וכֹהֵן אמר שהאלגוריתם של Dijkstra לא עובד? גם Dana Levi שאלה.", ["נועה כהן", "כהן", "Dana Levi"]);
    expect(r.text).not.toMatch(/נועה|כהן|Dana|Levi/);
    expect(r.text).toContain("Dijkstra");
    expect(r.text).toContain("האלגוריתם");
    expect(r.counts.name).toBeGreaterThanOrEqual(3);
  });

  it("does not remove a name that is only part of a longer word", () => {
    expect(scrubPII("הכהנים", ["כהן"]).text).toBe("הכהנים");
    expect(scrubPII("Danae", ["Dana"]).text).toBe("Danae");
  });

  it("removes URLs that carry query strings (tokens, session ids)", () => {
    expect(scrubPII("ראו https://moodle.example/mod/x.php?id=5&token=abc").text).toBe("ראו [link]");
  });

  it("splits pasted questions", () => {
    expect(splitQuestions("1. מה זה BFS?\n2. איך עובד heap?\n\nשאלה חופשית\nבשתי שורות")).toEqual(["מה זה BFS?", "איך עובד heap?", "שאלה חופשית\nבשתי שורות"]);
  });
});

describe("class statistics", () => {
  it("gives mean, median, sample std and quartiles", () => {
    const s = summarize([90, 70, null, 80, 60, 100]);
    expect(s).toMatchObject({ n: 5, missing: 1, mean: 80, median: 80, q1: 70, q3: 90, iqr: 20, min: 60, max: 100 });
    expect(s.std).toBeCloseTo(15.811, 3);
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
  });

  it("handles no grades and one grade without NaN in the spread", () => {
    expect(summarize([null, undefined]).n).toBe(0);
    expect(summarize([77]).std).toBe(0);
  });

  it("reads a pasted column and converts to percent", () => {
    expect(parseGradeColumn("95\n\n-\n82.5\nabc\n70")).toEqual([95, null, null, 82.5, null, 70]);
    expect(toPercent(7, 0, 10)).toBe(70);
  });
});

describe("office hours", () => {
  const plan = { days: [0, 2], start: "14:00", end: "15:00", slotMin: 20, weeks: 2, from: "2026-12-20", place: "טאוב 4, חדר 412", course: "מבני נתונים" };
  it("makes slots on the chosen days", () => {
    const s = makeSlots(plan);
    expect(s).toHaveLength(12); // 2 days × 3 slots × 2 weeks
    expect(s[0].start.getDay()).toBe(0);
    expect(s[0].start.getHours()).toBe(14);
    expect(s[2].end.getHours()).toBe(15);
    expect(makeSlots({ ...plan, slotMin: 0 })).toHaveLength(4);
    expect(makeSlots({ ...plan, end: "13:00" })).toHaveLength(0);
  });
  it("writes a valid calendar file with stable ids and the place", () => {
    const ics = officeHoursIcs(plan, makeSlots(plan), "שעות קבלה", 1_800_000_000);
    expect(ics.split("\r\n").filter((l) => l === "BEGIN:VEVENT")).toHaveLength(12);
    expect(ics).toContain("LOCATION:טאוב 4\\, חדר 412");
    expect(ics).toBe(officeHoursIcs(plan, makeSlots(plan), "שעות קבלה", 1_800_000_000));
    for (const l of ics.split("\r\n")) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
  });
});
