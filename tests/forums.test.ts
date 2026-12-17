import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { forumKind, pickForums, syncForums, toDiscussion } from "../src/moodle/forums";
import { staffContacts } from "../src/moodle/sync";
import { db, type Account } from "../src/db/db";
import type { MoodleClient } from "../src/moodle/client";

describe("forums", () => {
  it("tells staff announcements from discussions", () => {
    expect(forumKind({ type: "news", name: "Announcements" })).toBe("announcement");
    expect(forumKind({ type: "general", name: "הודעות הקורס" })).toBe("announcement");
    expect(forumKind({ type: "general", name: "פורום שאלות" })).toBe("forum");
  });

  it("keeps a few forums per course, announcements first, no Q&A or single-discussion forums", () => {
    const f = (course: number, type: string, name: string) => ({ course, type, name, id: Math.random() });
    const picked = pickForums([f(1, "general", "A"), f(1, "news", "News"), f(1, "qanda", "Q"), f(1, "general", "B"), f(1, "general", "C"), f(2, "single", "S")]);
    expect(picked.map((x) => x.name)).toEqual(["News", "A", "B"]);
  });

  it("maps a discussion and stays read until something new is added", () => {
    const raw = { id: 9, discussion: 77, name: "Exam moved &amp; room", message: "<p>hi</p>", userfullname: "Dr. K", created: 100, timemodified: 200, numreplies: "3", pinned: true };
    const d = toDiscussion("acc:5", { id: 1, name: "News", kind: "announcement" }, raw);
    expect(d).toMatchObject({ id: "acc:5:77", subject: "Exam moved & room", replies: 3, pinned: true, modified: 200, read: undefined });
    expect(toDiscussion("acc:5", { id: 1, name: "News", kind: "announcement" }, raw, { ...d, read: true }).read).toBe(true);
    expect(toDiscussion("acc:5", { id: 1, name: "News", kind: "announcement" }, { ...raw, timemodified: 300 }, { ...d, read: true }).read).toBeUndefined();
  });

  it("skips a forum the site closes, keeps the rest, and drops discussions that are gone", async () => {
    const account = { id: "acc" } as Account;
    await db.discussions.put(toDiscussion("acc:1", { id: 10, name: "News", kind: "announcement" }, { id: 1, discussion: 500, timemodified: 1 }));
    const client = {
      forumsByCourses: async () => [{ id: 10, course: 1, type: "news", name: "News" }, { id: 11, course: 1, type: "general", name: "Talk" }],
      forumDiscussions: async (id: number) => { if (id === 11) throw new Error("accessexception"); return [{ id: 2, discussion: 501, name: "New", timemodified: 5 }]; },
    } as unknown as MoodleClient;
    expect(await syncForums(client, account, [1])).toBe(false);
    expect((await db.discussions.where("courseId").equals("acc:1").toArray()).map((d) => d.discussionId)).toEqual([501]);
  });
});

describe("staff contacts", () => {
  it("keeps name, role and a valid email only", () => {
    expect(staffContacts([
      { fullname: "Dr. Cohen", email: "cohen@uni.ac.il", roles: [{ name: "מרצה", shortname: "editingteacher" }] },
      { fullname: "TA", email: "not an email", roles: [{ name: "", shortname: "teacher" }] },
      { fullname: "Hidden" },
    ])).toEqual([
      { name: "Dr. Cohen", role: "מרצה", email: "cohen@uni.ac.il" },
      { name: "TA", role: "teacher", email: undefined },
      { name: "Hidden", role: "", email: undefined },
    ]);
  });
});
