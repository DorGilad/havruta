import { describe, expect, it } from "vitest";
import { isDone, submissionState, toCheck } from "../src/moodle/submission";
import { mergeDeadlines } from "../src/reminders";
import type { Assignment, Course } from "../src/db/db";

const now = 1_800_000_000;
const course: Course = { id: "a:1", accountId: "a", moodleId: 1, shortname: "c", fullname: "קורס", courseHash: "h", role: "student", lastSync: 0 } as Course;
const A = (id: number, inDays: number, submissionStatus?: string): Assignment => ({ id: `a:1:${id}`, courseId: "a:1", assignId: id, cmid: id + 100, name: `ת${id}`, intro: "", duedate: now + inDays * 86400, submissionStatus });

describe("submission state", () => {
  it("reads Moodle's answer", () => {
    expect(submissionState({ lastattempt: { submission: { status: "submitted" } } })).toBe("submitted");
    expect(submissionState({ lastattempt: { teamsubmission: { status: "submitted" }, submission: { status: "new" } } })).toBe("submitted");
    expect(submissionState({ lastattempt: { submission: { status: "new" }, gradingstatus: "graded" } })).toBe("graded");
    expect(submissionState({ lastattempt: { submission: { status: "draft" } } })).toBe("draft");
    expect(submissionState({})).toBeUndefined();
    expect(isDone("graded") && isDone("submitted") && !isDone("draft") && !isDone(undefined)).toBe(true);
  });

  it("asks only about what is not known to be done", () => {
    const list = [A(1, 2, "submitted"), A(2, 2), A(3, -400), A(4, -1, "draft")];
    expect(toCheck(list, now).map((a) => a.assignId)).toEqual([4, 2]);
  });

  it("keeps submitted work out of reminders, early or past, and keeps open work in", () => {
    const list = [A(1, 3, "submitted"), A(2, -2, "submitted"), A(3, 3), A(4, -2), A(5, 1, "graded")];
    const ids = mergeDeadlines(list, [], [course], now - 7 * 86400, now + 14 * 86400).map((d) => d.id);
    expect(ids).toEqual(["a:1:4", "a:1:3"]); // overdue unsubmitted, then upcoming unsubmitted
  });
});
