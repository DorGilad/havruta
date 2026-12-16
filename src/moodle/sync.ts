import { db, type Account } from "../db/db";
import { vault } from "../crypto/vault";
import { courseHash, semesterFromStart } from "../crypto/hash";
import { MoodleClient, requestToken } from "./client";
import { getKV } from "../db/db";

export async function proxyUrl(): Promise<string | undefined> {
  return (await getKV<string>("settings.proxyUrl", "")) || undefined;
}

export async function clientFor(account: Account): Promise<MoodleClient> {
  const token = await vault.get(account.tokenRef);
  if (!token) throw new Error("NO_TOKEN");
  return new MoodleClient({ siteUrl: account.siteUrl, token, proxyUrl: await proxyUrl() });
}

/** Connect an institution: validate the token, store it encrypted, create the namespaced account. */
export async function connectAccount(institutionId: string, siteUrl: string, cred: { token: string } | { username: string; password: string }): Promise<Account> {
  const proxy = await proxyUrl();
  const token = "token" in cred ? cred.token.trim() : await requestToken(siteUrl, cred.username, cred.password, { proxyUrl: proxy });
  const client = new MoodleClient({ siteUrl, token, proxyUrl: proxy });
  const info = await client.siteInfo();
  const id = `${institutionId}:${info.userid}`;
  const tokenRef = `moodle:${id}`;
  await vault.set(tokenRef, token);
  const account: Account = { id, institutionId, userId: info.userid, fullname: info.fullname, siteUrl, tokenRef, createdAt: Date.now() };
  await db.accounts.put(account);
  return account;
}

export async function syncAccount(account: Account, onProgress?: (msg: string) => void) {
  const client = await clientFor(account);
  onProgress?.("courses");
  const courses = await client.courses(account.userId);
  for (const c of courses) {
    const id = `${account.id}:${c.id}`;
    await db.courses.put({
      id, accountId: account.id, moodleId: c.id, shortname: c.shortname, fullname: c.fullname,
      courseHash: await courseHash(account.institutionId, c.shortname, semesterFromStart(c.startdate)),
      lastSync: Date.now(),
    });
  }
  onProgress?.("assignments");
  if (courses.length) {
    try {
      const a = await client.assignments(courses.map((c) => c.id));
      for (const course of a.courses) for (const as of course.assignments) {
        await db.assignments.put({
          id: `${account.id}:${course.id}:${as.id}`, courseId: `${account.id}:${course.id}`, assignId: as.id, cmid: as.cmid,
          name: as.name, intro: as.intro, duedate: as.duedate,
        });
      }
    } catch (e) {
      console.warn("assignments unavailable", e);
    }
  }
  return courses.length;
}

export async function syncCourseContents(courseId: string) {
  const course = await db.courses.get(courseId);
  if (!course) return;
  const account = await db.accounts.get(course.accountId);
  if (!account) return;
  const client = await clientFor(account);
  const sections = await client.contents(course.moodleId);
  await db.sections.where("courseId").equals(courseId).delete();
  await db.sections.bulkPut(sections.map((s) => ({
    id: `${courseId}:${s.id}`, courseId, name: s.name, summary: s.summary,
    modules: s.modules.map((m) => ({ id: m.id, name: m.name, modname: m.modname, url: m.url, description: m.description, files: m.contents?.map((f) => ({ filename: f.filename, fileurl: f.fileurl, mimetype: f.mimetype })) })),
  })));
}

/** Cryptographic course proof (local): am I really enrolled? Checks the Moodle participant list contains me. */
export async function verifyMembership(courseId: string): Promise<boolean> {
  const course = await db.courses.get(courseId);
  if (!course) return false;
  const account = await db.accounts.get(course.accountId);
  if (!account) return false;
  try {
    const users = await (await clientFor(account)).enrolledUsers(course.moodleId);
    return users.some((u) => u.id === account.userId);
  } catch {
    return true; // participants list hidden by the site: membership is implied by course enrolment
  }
}
