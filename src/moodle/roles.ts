/** Classifies a user's Moodle roles in a course as teaching staff or student. */
export type CourseRole = "staff" | "student" | "unknown";

export interface MoodleRole { roleid?: number; name?: string; shortname?: string }

// Covers Moodle defaults (editingteacher, teacher, manager) plus common custom roles,
// including Hebrew names used by Israeli institutions (מרצה, מתרגל/ת, עוזר/ת הוראה, בודק/ת).
// "teacher" anywhere also catches custom roles such as teacher_ne or assistantteacher.
const STAFF = /(teacher|manager|coursecreator|^ta$|^ta[\s_-]|[\s_-]ta$|assist|tutor|grader|checker|marker|lecturer|instructor|professor|faculty|staff|מרצה|מתרגל|עוזר|עוזרת|בודק|בודקת|מנחה|מדריך|מדריכה|אחראי|סגל|צוות|מורה)/i;
const STUDENT = /(student|learner|סטודנט|תלמיד)/i;

export function classifyRoles(roles: MoodleRole[]): CourseRole {
  const labels = roles.flatMap((r) => [r.shortname ?? "", r.name ?? ""]).filter(Boolean);
  if (labels.some((l) => STAFF.test(l))) return "staff";
  if (labels.some((l) => STUDENT.test(l))) return "student";
  return "unknown";
}

/** Fallback when roles are hidden: being able to edit the course or open the gradebook means staff. */
/**
 * In Moodle (course/lib.php, course_get_user_administration_options): update = course:update,
 * gradebook = grade:manage, reports = site:viewreports, backup = backup:backupcourse.
 * Editing teachers have all of these; non-editing teachers (TAs) usually still have site:viewreports;
 * students have none.
 */
export function roleFromAdminOptions(options: { name: string; available: boolean }[]): CourseRole {
  const can = (n: string) => options.some((o) => o.name === n && o.available);
  return can("update") || can("gradebook") || can("editcompletion") || can("reports") || can("backup") ? "staff" : "student";
}

export function normaliseName(n: string): string {
  return n.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}
