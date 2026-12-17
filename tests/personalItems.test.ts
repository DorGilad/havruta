import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { draftFromItem, itemFromDraft, moveItem, movedTo, newDraft, saveDraft, setDone } from "../src/planner/personal";
import { db } from "../src/db/db";
import { dueBetween, dueReminder } from "../src/reminders";

const day = new Date(2026, 11, 20); // a Sunday
const sec = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m, d, h, min).getTime() / 1000;

describe("personal calendar items", () => {
  it("a timed meeting stores start and end; an all-day task is due at 23:59", () => {
    const m = itemFromDraft({ ...newDraft(day, "14:30"), title: "Office hours" });
    expect(m).toMatchObject({ kind: "meeting", due: sec(2026, 11, 20, 14, 30), endAt: sec(2026, 11, 20, 15, 30) });
    const t = itemFromDraft({ ...newDraft(day), title: " Print sheet " });
    expect(t).toMatchObject({ kind: "task", title: "Print sheet", allDay: true, due: sec(2026, 11, 20, 23, 59), endAt: undefined });
    expect(draftFromItem(m)).toMatchObject({ date: "2026-12-20", start: "14:30", end: "15:30", allDay: false, kind: "meeting" });
  });

  it("an end before the start becomes one hour", () => {
    const m = itemFromDraft({ ...newDraft(day, "10:00"), end: "09:00", title: "x" });
    expect(m.endAt! - m.due).toBe(3600);
  });

  it("moving keeps the time of day and the length; a time can be given", () => {
    const m = itemFromDraft({ ...newDraft(day, "14:30"), title: "x" });
    expect(movedTo(m, new Date(2026, 11, 23))).toEqual({ due: sec(2026, 11, 23, 14, 30), endAt: sec(2026, 11, 23, 15, 30) });
    expect(movedTo(m, new Date(2026, 11, 23), "09:00").due).toBe(sec(2026, 11, 23, 9));
  });

  it("done items leave reminders and deadline lists but stay in the calendar; Undo puts a move back", async () => {
    const it1 = await saveDraft({ ...newDraft(day, "12:00"), title: "Meet", remindMin: 60 });
    const from = sec(2026, 11, 19), to = sec(2026, 11, 27);
    let list = await dueBetween(from, to);
    const mine = list.find((x) => x.personal?.id === it1.id)!;
    expect(mine.personal).toMatchObject({ kind: "meeting", done: false, remindMin: 60 });
    expect(mine.url).toBe(`#/calendar?item=${it1.id}`);
    await setDone(it1.id, true);
    expect((await dueBetween(from, to)).some((x) => x.personal?.id === it1.id)).toBe(false);
    list = await dueBetween(from, to, true);
    expect(list.find((x) => x.personal?.id === it1.id)?.personal?.done).toBe(true);
    const undo = await moveItem(it1.id, new Date(2026, 11, 24));
    expect((await db.plannerItems.get(it1.id))!.due).toBe(sec(2026, 11, 24, 12));
    await undo!();
    expect((await db.plannerItems.get(it1.id))!.due).toBe(sec(2026, 11, 20, 12));
  });

  it("an item's own reminder time is used", () => {
    const item = { id: "x", courseId: "", courseName: "", name: "n", due: 10_000, kind: "personal-meeting", url: "" };
    expect(dueReminder(item, [1], 10_000 - 3500, new Set())).toMatchObject({ offset: 1 });
    expect(dueReminder(item, [0.25], 10_000 - 3500, new Set())).toBeNull();
  });
});
