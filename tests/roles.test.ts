import { describe, expect, it } from "vitest";
import { classifyRoles, normalizeRole } from "../src/moodle/roles";

const r = (name: string) => [{ name, shortname: "" }];

describe("role labels", () => {
  it("normalises niqqud, gershayim, slashes and case", () => {
    expect(normalizeRole("מְתַרְגֵּל/ת")).toBe("מתרגל ת");
    expect(normalizeRole("עוזר/ת  הוראה")).toBe("עוזר ת הוראה");
    expect(normalizeRole("Teaching-Assistant")).toBe("teaching assistant");
    expect(normalizeRole('מרכז קורס ״ראשי״')).toBe("מרכז קורס ראשי");
  });

  it("recognises staff in English and Hebrew, all genders", () => {
    for (const n of ["editingteacher", "teacher", "lecturer", "coursecreator", "manager", "ta", "teachingassistant", "grader", "instructor", "tutor",
      "מרצה", "מרצה אחראי", "מרצה אחראית", "מרכז קורס", "מרכזת קורס", "מתרגל", "מתרגלת", "מתרגל/ת", "מְתַרְגֵּל", "עוזר הוראה", "עוזרת הוראה", "עוזר/ת הוראה",
      "בודק", "בודקת", "בודק/ת", "בודק תרגילים", "בודקת תרגילים", "מנחה", "מדריך", "מדריכה", "רכז הוראה", "רכזת הוראה"]) {
      expect(classifyRoles(r(n)), n).toBe("staff");
    }
  });

  it("recognises students", () => {
    for (const n of ["student", "סטודנט", "סטודנטית", "לומד", "לומדת", "תלמיד", "תלמידה"]) expect(classifyRoles(r(n)), n).toBe("student");
  });

  it("does not take words that merely contain 'ta' for staff", () => {
    expect(classifyRoles(r("guest"))).toBe("unknown");
    expect(classifyRoles(r("data analyst"))).toBe("unknown");
  });

  it("uses the institution's custom role map first", () => {
    expect(classifyRoles(r("חונך"))).toBe("unknown");
    expect(classifyRoles(r("חונך"), { "חונך": "staff" })).toBe("staff");
    expect(classifyRoles([{ shortname: "auditor_custom" }], { "auditor custom": "student" })).toBe("student");
  });

  it("staff wins over student when a user has both roles", () => {
    expect(classifyRoles([{ shortname: "student" }, { shortname: "teacher" }])).toBe("staff");
  });
});
