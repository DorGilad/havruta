import { describe, expect, it } from "vitest";
import { mergeChunks, parseSourceRef, quoteFor } from "../src/study/cite";

describe("citation panel", () => {
  it("merges overlapping chunks and keeps each span", () => {
    const { text, spans } = mergeChunks([
      { id: "b", index: 1, text: "world, and more text" },
      { id: "a", index: 0, text: "hello world, and" },
    ]);
    expect(text).toBe("hello world, and more text");
    const [s, e] = spans.get("b")!;
    expect(text.slice(s, e)).toBe("world, and more text");
    expect(text.slice(...spans.get("a")!)).toBe("hello world, and");
  });
  it("chunks without overlap join with a line break", () => {
    const { text, spans } = mergeChunks([{ id: "a", index: 0, text: "שורה א" }, { id: "b", index: 1, text: "שורה ב" }]);
    expect(text).toBe("שורה א\nשורה ב");
    expect(text.slice(...spans.get("b")!)).toBe("שורה ב");
  });
  it("parses source references in both languages", () => {
    expect(parseSourceRef("lec1.pdf, p. 2")).toEqual({ title: "lec1.pdf", page: 2 });
    expect(parseSourceRef("[הרצאה 4.pdf, עמ׳ 12]")).toEqual({ title: "הרצאה 4.pdf", page: 12 });
    expect(parseSourceRef("notes")).toBeNull();
  });
  it("quote block", () => {
    expect(quoteFor("a\nb", "x.pdf", "p. 3")).toBe("> a\n> b\n> — *x.pdf, p. 3*\n");
  });
});
