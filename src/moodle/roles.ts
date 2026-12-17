/** Classifies a user's Moodle roles in a course as teaching staff or student. */
export type CourseRole = "staff" | "student" | "unknown";

export interface MoodleRole { roleid?: number; name?: string; shortname?: string }

// Covers Moodle defaults (editingteacher, teacher, manager) plus common custom roles,
// including Hebrew names used by Israeli institutions (מרצה, מתרגל/ת, עוזר/ת הוראה, בודק/ת).
// "teacher" anywhere also catches custom roles such as teacher_ne or assistantteacher.
const STAFF = /(teacher|manager|coursecreator|^ta$|^ta |\bta$|assist|tutor|grader|checker|marker|lecturer|instructor|professor|faculty|staff|מרצה|מתרגל|עוזר|עוזרת|בודק|בודקת|מנחה|מדריך|מדריכה|אחראי|מרכז|מרכזת|רכז|רכזת|סגל|צוות|מורה)/i;
const STUDENT = /(student|learner|סטודנט|תלמיד|לומד|לומדת)/i;

/**
 * Role label in a comparable form: Unicode-normalised, lowercase, without Hebrew niqqud/cantillation,
 * without gershayim/quotes, and with "/", ".", "-", "_" and repeated spaces turned into one space.
 * "מתרגל/ת" → "מתרגל ת", "מרצה אחראי/ת" → "מרצה אחראי ת", "Teaching-Assistant" → "teaching assistant".
 */
export function normalizeRole(label: string): string {
  return label
    .normalize("NFKD")
    .replace(/[\u0591-\u05C7]/g, "")
    .replace(/[\u05F3\u05F4"'`’‘“”]/g, "")
    .toLowerCase()
    .replace(/[\/.,;:()\[\]_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Per-institution names for custom roles, keyed by the normalised label (see normalizeRole). */
export type RoleMap = Record<string, CourseRole>;

export function classifyRoles(roles: MoodleRole[], custom: RoleMap = {}): CourseRole {
  const labels = roles.flatMap((r) => [r.shortname ?? "", r.name ?? ""]).filter(Boolean).map(normalizeRole);
  const customMap = Object.fromEntries(Object.entries(custom).map(([k, v]) => [normalizeRole(k), v]));
  const mapped = labels.map((l) => customMap[l]).filter(Boolean);
  if (mapped.includes("staff")) return "staff";
  if (labels.some((l) => STAFF.test(l))) return "staff";
  if (mapped.includes("student")) return "student";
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
