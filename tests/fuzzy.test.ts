import { describe, expect, it } from "vitest";
import { normalize, rank, score } from "../src/search/fuzzy";

describe("palette fuzzy search", () => {
  it("drops niqqud, quotes and final letters", () => {
    expect(normalize("מִבְחָן")).toBe("מבחנ");
    expect(normalize('חדו"א 2מ׳')).toBe("חדוא 2מ");
    expect(normalize("Café  Data-Structures")).toBe("cafe data structures");
  });
  it("finds Hebrew titles typed without quotes or niqqud", () => {
    expect(score("חדוא", 'חדו"א 1')).toBeGreaterThan(0);
    expect(score("מבחן", "מִבְחָן עבר")).toBeGreaterThan(0);
    expect(score("פיזיקה", "מבני נתונים")).toBe(0);
    expect(score("מבני נת", "מבני נתונים")).toBeGreaterThan(0);
  });
  it("is case-insensitive in English and needs every word", () => {
    expect(score("DATA str", "Data Structures")).toBeGreaterThan(0);
    expect(score("data zebra", "Data Structures")).toBe(0);
  });
  it("ranks a start match above a middle match above letters in order", () => {
    const items = [
      { id: "a", title: "Linear algebra" },
      { id: "b", title: "Algebra 1" },
      { id: "c", title: "Calculus and geometry" },
    ];
    expect(rank("algebra", items).map((x) => x.id)).toEqual(["b", "a"]);
    expect(rank("algb", items).map((x) => x.id)).toContain("b");
  });
  it("searches the extra field with a lower weight", () => {
    const items = [{ id: "x", title: "Homework 3", extra: "מבוא למדעי המחשב" }, { id: "y", title: "מבוא למדעי המחשב" }];
    expect(rank("מבוא", items).map((x) => x.id)).toEqual(["y", "x"]);
  });
  it("returns everything (capped) for an empty query", () => {
    expect(rank("", Array.from({ length: 50 }, (_, i) => ({ id: String(i), title: "t" })), 10)).toHaveLength(10);
  });
});
