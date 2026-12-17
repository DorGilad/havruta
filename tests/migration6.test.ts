import "fake-indexeddb/auto";
import Dexie from "dexie";
import { describe, expect, it } from "vitest";
import { HavrutaDB } from "../src/db/db";

describe("schema 6 upgrade", () => {
  it("keeps every post and course from schema 5 and indexes the cross-semester id", async () => {
    const name = "havruta-upgrade-test";
    const old = new Dexie(name);
    old.version(5).stores({
      accounts: "id, institutionId", courses: "id, accountId, courseHash", sections: "id, courseId", assignments: "id, courseId, duedate",
      posts: "id, courseHash, groupId, createdAt, kind", groups: "id, courseHash", outbox: "++id, kind, createdAt", kv: "key",
      deadlines: "id, courseId, due", grades: "id, courseId", classes: "id, courseId, day",
      studyDocs: "id, courseId", studyChunks: "id, docId, courseId", flashcards: "id, courseId, due",
    });
    await old.table("posts").bulkPut([
      { id: "p1", courseHash: "h1", kind: "question", author: "a", body: "x", tags: [], createdAt: 1, upvotes: 2, voters: [] },
      { id: "p2", courseHash: "h1", kind: "past_exam", author: "b", body: "y", tags: [], createdAt: 2, upvotes: 0, voters: [] },
    ]);
    await old.table("courses").put({ id: "c1", accountId: "acc", moodleId: 1, shortname: "234114-2025A", fullname: "x", courseHash: "h1", lastSync: 1 });
    old.close();

    const db = new HavrutaDB(name);
    await db.open();
    expect(db.verno).toBe(6);
    expect(await db.posts.count()).toBe(2);
    expect((await db.posts.get("p1"))?.upvotes).toBe(2);
    expect((await db.courses.get("c1"))?.courseHash).toBe("h1");
    await db.posts.where("courseHash").equals("h1").modify({ courseKey: "k1" });
    expect(await db.posts.where("courseKey").equals("k1").count()).toBe(2);
    db.close();
  });
});
