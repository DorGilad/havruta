import { describe, expect, it } from "vitest";
import { canonicalCode, courseHash, courseKey } from "../src/crypto/hash";

describe("course id across semesters", () => {
  it("removes semester and year markers", () => {
    const same = (a: string, b: string) => expect(canonicalCode(a)).toBe(canonicalCode(b));
    same("234114-2025A", "234114-2026B");
    same("234114 2025a", "234114");
    same("Calculus 1 2024-25", "Calculus 1 2025/2026");
    same('מבוא למדמ"ח תשפ"ו סמסטר א', "מבוא למדמ״ח תשפ״ה סמסטר ב");
    same("CS101_F24", "CS101_S25");
    same("0368-1105 (אביב)", "0368-1105 (חורף)");
    same("Linear Algebra - Fall 2024", "Linear Algebra - Spring 2025");
    same("Physics 1 Semester A 2025", "physics 1 sem 2");
  });

  it("keeps course numbers", () => {
    expect(canonicalCode("234114-2025A")).toBe("234114");
    expect(canonicalCode("0368-1105")).toBe("0368 1105");
    expect(canonicalCode("1040 2025")).toBe("1040"); // 1040 isn't a year
    expect(canonicalCode("Math 1001")).toBe("math 1001");
    expect(canonicalCode("2025")).toBe("2025"); // never empty
  });

  it("links Technion courses across terms", async () => {
    const { institutionById } = await import("../src/moodle/institutions");
    const rules = institutionById("il-technion")!.canonicalCodeRules;
    expect(canonicalCode("00440268.200", rules)).toBe("00440268");
    expect(canonicalCode("00440268.201", rules)).toBe(canonicalCode("00440268.200", rules));
    expect(canonicalCode('סדנת מתרגלים חדשים - חורף תשפ"ז', rules)).toBe("סדנת מתרגלים חדשים");
  });

  it("applies the institution's own rules first", () => {
    expect(canonicalCode("234114.T01.2025", [/\.t\d+/g])).toBe("234114");
  });

  it("gives one key per course and leaves the old per-semester id unchanged", async () => {
    expect(await courseKey("il-technion", canonicalCode("234114-2025A"))).toBe(await courseKey("il-technion", canonicalCode("234114-2026B")));
    expect(await courseKey("il-technion", "234114")).not.toBe(await courseKey("il-haifa", "234114"));
    // v1 hashes stay as they were, so existing feeds and groups keep their posts
    expect(await courseHash("il-technion", "234114-2025A", "2025A")).toBe("a23ed18fe6d5e416b57bbaee1112c4f2d716e34a4813b00f11f842b2b7ba026a");
  });
});
