import Dexie, { type Table } from "dexie";

/** Every Moodle-derived row is namespaced by accountId = `${institutionId}:${userId}`. */
export interface Account {
  id: string; // `${institutionId}:${userId}`
  institutionId: string;
  userId: number;
  fullname: string;
  siteUrl: string;
  /** Token is stored encrypted (vault blob), never in plain text. */
  tokenRef: string;
  createdAt: number;
}

export interface Course {
  id: string; // `${accountId}:${moodleId}`
  accountId: string;
  moodleId: number;
  shortname: string;
  fullname: string;
  /** Deterministic SHA-256 course hash (institution + shortname + semester) used as the social room id. */
  courseHash: string;
  category?: string;
  /** My role in this course, detected from Moodle. */
  role?: "staff" | "student" | "unknown";
  roleNames?: string[];
  lastSync: number;
}

export interface CourseSection {
  id: string; // `${courseId}:${sectionId}`
  courseId: string;
  name: string;
  summary: string;
  modules: { id: number; name: string; modname: string; url?: string; description?: string; files?: { filename: string; fileurl: string; mimetype?: string }[] }[];
}

export interface Assignment {
  id: string; // `${courseId}:${assignId}`
  courseId: string;
  assignId: number;
  cmid: number;
  name: string;
  intro: string;
  duedate: number; // unix seconds, 0 = none
  submissionStatus?: string;
}

export type PostKind = "summary" | "question" | "answer" | "solution" | "discussion";

export interface Attachment { name: string; url: string; size?: number }

export interface Post {
  id: string; // nostr event id or local uuid
  courseHash: string;
  kind: PostKind;
  author: string; // pubkey hex
  authorName?: string;
  title?: string;
  body: string;
  tags: string[]; // syllabus unit / assignment anchors
  createdAt: number; // unix seconds
  upvotes: number;
  votedByMe?: boolean;
  /** Pubkeys that upvoted: one vote per person, and my own vote is not counted twice when the relay echoes it. */
  voters?: string[];
  /** Set on replies: the question or post this answers. */
  parentId?: string;
  /** Files shared through the author's cloud (view links). */
  attachments?: Attachment[];
  hidden?: boolean; // client-side moderation
  pending?: boolean; // waiting in outbox
  groupId?: string;
  /** Signed claim "I am teaching staff in this course" + Moodle full name. Readers verify it against their own participant list. */
  staffClaim?: string;
  /** Staff who marked this post as a verified answer: pubkey -> claimed Moodle name. */
  staffVerifications?: Record<string, string>;
}

export interface Group {
  id: string;
  name: string;
  courseHash: string;
  /** base64 AES-GCM raw key shared via invite link fragment */
  key: string;
  createdAt: number;
}

export interface OutboxItem {
  id?: number;
  kind: "nostr-publish" | "cloud-backup";
  payload: unknown;
  createdAt: number;
  attempts: number;
  lastError?: string;
}

/** Anything with a due time from the Moodle calendar: quizzes, forums, workshops, assignments… */
export interface Deadline {
  id: string; // `${accountId}:event:${eventId}`
  courseId: string;
  name: string;
  due: number; // unix seconds
  modulename?: string; // assign, quiz, forum…
  instance?: number;
  url?: string;
}

export interface KV {
  key: string;
  value: unknown;
  updatedAt: number;
}

export class HavrutaDB extends Dexie {
  accounts!: Table<Account, string>;
  courses!: Table<Course, string>;
  sections!: Table<CourseSection, string>;
  assignments!: Table<Assignment, string>;
  posts!: Table<Post, string>;
  groups!: Table<Group, string>;
  outbox!: Table<OutboxItem, number>;
  kv!: Table<KV, string>;
  deadlines!: Table<Deadline, string>;

  constructor(name = "havruta") {
    super(name);
    this.version(1).stores({
      accounts: "id, institutionId",
      courses: "id, accountId, courseHash",
      sections: "id, courseId",
      assignments: "id, courseId, duedate",
      posts: "id, courseHash, groupId, createdAt, kind",
      groups: "id, courseHash",
      outbox: "++id, kind, createdAt",
      kv: "key",
    });
    this.version(2).stores({ deadlines: "id, courseId, due" });
  }
}

export const db = new HavrutaDB();

export async function getKV<T>(key: string, fallback: T): Promise<T> {
  const row = await db.kv.get(key);
  return row ? (row.value as T) : fallback;
}

export async function setKV(key: string, value: unknown) {
  await db.kv.put({ key, value, updatedAt: Date.now() });
}

/**
 * Keys that belong to this device only and never go into a backup:
 * the vault (travels separately, and only if the user allows it), cloud handles/tokens, usage counters.
 */
export const isDeviceLocalKey = (k: string) => /^(vault\.|cloud\.|onedrive\.|votes\.parked\.|vote\.|remind\.sent\.)/.test(k);

/** Export everything except secrets and device-local state. */
export async function exportSnapshot() {
  const [accounts, courses, sections, assignments, posts, groups, allKv] = await Promise.all([
    db.accounts.toArray(), db.courses.toArray(), db.sections.toArray(), db.assignments.toArray(),
    db.posts.toArray(), db.groups.toArray(), db.kv.toArray(),
  ]);
  const kv = allKv.filter((r) => !isDeviceLocalKey(r.key));
  return { v: 1, exportedAt: Date.now(), accounts, courses, sections, assignments, posts, groups, kv };
}

export type Snapshot = Awaited<ReturnType<typeof exportSnapshot>>;

/** Field-level last-writer-wins merge on import (by updatedAt for kv, by id otherwise). */
export async function importSnapshot(s: Snapshot) {
  await db.transaction("rw", [db.accounts, db.courses, db.sections, db.assignments, db.posts, db.groups, db.kv], async () => {
    await db.accounts.bulkPut(s.accounts);
    await db.courses.bulkPut(s.courses);
    await db.sections.bulkPut(s.sections);
    await db.assignments.bulkPut(s.assignments);
    for (const p of s.posts) {
      const cur = await db.posts.get(p.id);
      await db.posts.put(cur ? { ...p, upvotes: Math.max(cur.upvotes, p.upvotes), hidden: cur.hidden ?? p.hidden } : p);
    }
    await db.groups.bulkPut(s.groups);
    for (const row of s.kv) {
      if (isDeviceLocalKey(row.key)) continue;
      const cur = await db.kv.get(row.key);
      if (!cur || cur.updatedAt < row.updatedAt) await db.kv.put(row);
    }
  });
}
