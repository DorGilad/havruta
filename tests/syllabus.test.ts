import { describe, expect, it } from "vitest";
import { topicsFrom, readiness, nextStatus, type SyllabusState } from "../src/notes/syllabus";

const sections = [
  { id: "s1", name: "שבוע 1", modules: [{ id: 1, name: "הרצאה 1", modname: "resource" }, { id: 2, name: "פורום", modname: "forum" }, { id: 3, name: "תרגיל 1", modname: "assign" }] },
  { id: "s2", name: "שבוע 2", modules: [{ id: 4, name: "הקלטה", modname: "url" }, { id: 5, name: " ", modname: "page" }] },
];

describe("syllabus", () => {
  it("takes material modules and custom topics", () => {
    const s: SyllabusState = { items: {}, custom: [{ id: "x", title: "שחזור 2024" }] };
    expect(topicsFrom(sections, s).map((t) => t.key)).toEqual(["m:1", "m:4", "c:x"]);
  });
  it("readiness weights statuses, skips hidden, counts minutes and days", () => {
    const s: SyllabusState = { items: { "m:1": { status: "mastered", exam: true }, "m:4": { status: "started", minutes: 40, exam: true }, "c:x": { hidden: true } }, custom: [{ id: "x", title: "x" }], examDate: 10 * 86_400_000 };
    const r = readiness(topicsFrom(sections, s), s, { now: 7.5 * 86_400_000 });
    expect(r.total).toBe(2);
    expect(r.pct).toBe(65);
    expect(r.minutesLeft).toBe(40);
    expect(r.notReviewed.map((t) => t.key)).toEqual(["m:4"]);
    expect(r.daysLeft).toBe(3);
  });
  it("exam-only filter and empty course", () => {
    const s: SyllabusState = { items: { "m:1": { status: "reviewed", exam: true } }, custom: [] };
    expect(readiness(topicsFrom(sections, s), s, { examOnly: true }).pct).toBe(70);
    expect(readiness([], { items: {}, custom: [] }).pct).toBe(0);
  });
  it("status cycles", () => {
    expect(nextStatus()).toBe("started");
    expect(nextStatus("mastered")).toBe("none");
  });
});
