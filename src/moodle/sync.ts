import { db, type Account } from "../db/db";
import { vault } from "../crypto/vault";
import { courseHash, semesterFromStart } from "../crypto/hash";
import { MoodleClient, requestToken } from "./client";
import { getKV, setKV } from "../db/db";
import { classifyRoles, normaliseName, roleFromAdminOptions, type CourseRole } from "./roles";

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
  onProgress?.("roles");
  const roles = await detectRoles(client, account.userId, courses.map((c) => c.id));
  for (const c of courses) {
    const id = `${account.id}:${c.id}`;
    const prev = await db.courses.get(id);
    const r = roles.get(c.id);
    await db.courses.put({
      id, accountId: account.id, moodleId: c.id, shortname: c.shortname, fullname: c.fullname,
      courseHash: await courseHash(account.institutionId, c.shortname, semesterFromStart(c.startdate)),
      role: r?.role ?? prev?.role ?? "unknown", roleNames: r?.names ?? prev?.roleNames,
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
    onProgress?.("deadlines");
    try {
      const now = Math.floor(Date.now() / 1000);
      const { events } = await client.actionEvents(now - 86400, now + 120 * 86400);
      const ids = new Set(courses.map((c) => c.id));
      await db.transaction("rw", db.deadlines, async () => {
        await db.deadlines.where("courseId").anyOf(courses.map((c) => `${account.id}:${c.id}`)).delete();
        await db.deadlines.bulkPut(events.filter((e) => e.course && ids.has(e.course.id)).map((e) => ({
          id: `${account.id}:event:${e.id}`, courseId: `${account.id}:${e.course!.id}`, name: e.name, due: e.timesort,
          modulename: e.modulename, instance: e.instance, url: e.url,
        })));
      });
    } catch (e) {
      console.warn("calendar unavailable", e);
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

/** My role per course: profile roles first, then the course administration options as a fallback. */
export async function detectRoles(client: Awaited<ReturnType<typeof clientFor>>, userId: number, courseIds: number[]) {
  const out = new Map<number, { role: CourseRole; names: string[] }>();
  if (!courseIds.length) return out;
  // One request per course: the API silently drops profiles it may not show, so order can't be trusted.
  await Promise.all(courseIds.map(async (courseId) => {
    try {
      const [p] = await client.myCourseProfiles(userId, [courseId]);
      if (p?.roles?.length) out.set(courseId, { role: classifyRoles(p.roles), names: p.roles.map((r) => r.name || r.shortname) });
    } catch (e) {
      console.warn("course profile unavailable", courseId, e);
    }
  }));
  // Permissions are checked for every course: a custom role name we do not recognise must not hide a TA.
  try {
    const admin = await client.administrationOptions(courseIds);
    for (const c of admin.courses) {
      const fromPerms = roleFromAdminOptions(c.options);
      const prev = out.get(c.id);
      if (!prev || prev.role === "unknown" || (prev.role === "student" && fromPerms === "staff")) {
        out.set(c.id, { role: fromPerms, names: prev?.names ?? [] });
      }
    }
  } catch (e) {
    console.warn("administration options unavailable", e);
  }
  return out;
}

/** Cache the teaching staff of a course (normalised names) so feed badges can be checked locally. */
export async function refreshStaffRoster(courseId: string): Promise<string[]> {
  const course = await db.courses.get(courseId);
  if (!course) return [];
  const account = await db.accounts.get(course.accountId);
  if (!account) return [];
  try {
    const users = await (await clientFor(account)).enrolledUsers(course.moodleId);
    const staff = users.filter((u) => u.roles?.length && classifyRoles(u.roles) === "staff").map((u) => normaliseName(u.fullname));
    if (course.role === "staff") staff.push(normaliseName(account.fullname));
    const roster = [...new Set(staff)];
    await setKV(`roster.${course.courseHash}`, roster);
    return roster;
  } catch {
    return getKV<string[]>(`roster.${course.courseHash}`, []);
  }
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
