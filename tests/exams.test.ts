import { describe, expect, it } from "vitest";
import { byQuestion, cleanExam, cleanQuestionNo, compareExams, matchesExam, type ExamMeta } from "../src/social/exams";

const ex = (p: Partial<ExamMeta>): ExamMeta => ({ year: 2025, semester: "a", moed: "a", examKind: "official", hasOfficialSolution: false, ...p });

describe("past exams", () => {
  it("accepts valid details and rejects bad ones from relays", () => {
    expect(cleanExam({ year: 2024, semester: "b", moed: "special", examKind: "reconstruction", lecturer: "  ד״ר כהן ", hasOfficialSolution: true, questions: 5 }, 2026))
      .toEqual({ year: 2024, semester: "b", moed: "special", examKind: "reconstruction", lecturer: "ד״ר כהן", hasOfficialSolution: true, questions: 5 });
    expect(cleanExam({ year: 2024, semester: "winter", moed: "a", examKind: "official" })).toBeUndefined();
    expect(cleanExam({ year: 3000, semester: "a", moed: "a", examKind: "official" }, 2026)).toBeUndefined();
    expect(cleanExam({ year: 2024, semester: "a", moed: "a", examKind: "official", questions: 999, hasOfficialSolution: "yes" }, 2026))
      .toMatchObject({ questions: undefined, hasOfficialSolution: false });
    expect(cleanExam("nope")).toBeUndefined();
    expect([cleanQuestionNo(3), cleanQuestionNo(0), cleanQuestionNo("2"), cleanQuestionNo(1.5)]).toEqual([3, undefined, 2, undefined]);
  });

  it("filters by year, semester, sitting, type and staff approval", () => {
    const e = ex({ year: 2024, semester: "b", moed: "b", examKind: "reconstruction" });
    expect(matchesExam(e, {})).toBe(true);
    expect(matchesExam(e, { year: 2024, moed: "b" })).toBe(true);
    expect(matchesExam(e, { semester: "a" })).toBe(false);
    expect(matchesExam(e, { examKind: "official" })).toBe(false);
    expect(matchesExam(e, { staffVerified: true }, false)).toBe(false);
    expect(matchesExam(e, { staffVerified: true }, true)).toBe(true);
    expect(matchesExam(undefined, {})).toBe(false);
  });

  it("sorts newest first and groups replies by question", () => {
    const list = [ex({ year: 2023 }), ex({ year: 2025, moed: "b" }), ex({ year: 2025, semester: "b" }), ex({ year: 2025 })];
    expect(list.sort(compareExams).map((e) => `${e.year}${e.semester}${e.moed}`)).toEqual(["2025ba", "2025aa", "2025ab", "2023aa"]);
    expect(byQuestion([{ questionNo: 2 }, {}, { questionNo: 1 }, { questionNo: 2 }]).map(([n, r]) => [n, r.length])).toEqual([[0, 1], [1, 1], [2, 2]]);
  });
});
