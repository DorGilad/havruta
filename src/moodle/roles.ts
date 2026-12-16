/** Classifies a user's Moodle roles in a course as teaching staff or student. */
export type CourseRole = "staff" | "student" | "unknown";

export interface MoodleRole { roleid?: number; name?: string; shortname?: string }

// Covers Moodle defaults (editingteacher, teacher, manager) plus common custom roles,
// including Hebrew names used by Israeli institutions (מרצה, מתרגל/ת, עוזר/ת הוראה, בודק/ת).
const STAFF = /(editingteacher|^teacher$|noneditingteacher|manager|coursecreator|^ta$|assistant|tutor|grader|lecturer|instructor|professor|מרצה|מתרגל|עוזר|עוזרת|בודק|בודקת|מנחה|סגל|צוות הוראה|מורה)/i;
const STUDENT = /(^student$|learner|סטודנט|תלמיד)/i;

export function classifyRoles(roles: MoodleRole[]): CourseRole {
  const labels = roles.flatMap((r) => [r.shortname ?? "", r.name ?? ""]).filter(Boolean);
  if (labels.some((l) => STAFF.test(l))) return "staff";
  if (labels.some((l) => STUDENT.test(l))) return "student";
  return "unknown";
}

/** Fallback when roles are hidden: being able to edit the course or open the gradebook means staff. */
export function roleFromAdminOptions(options: { name: string; available: boolean }[]): CourseRole {
  const can = (n: string) => options.some((o) => o.name === n && o.available);
  return can("update") || can("gradebook") || can("editcompletion") ? "staff" : "student";
}

export function normaliseName(n: string): string {
  return n.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}
