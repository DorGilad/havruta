import { describe, expect, it } from "vitest";
import { goTarget, isHelpKey, isTyping, keyLetter } from "../src/lib/keys";

describe("keyboard shortcuts", () => {
  it("maps g + letter to routes", () => {
    expect(goTarget("d")).toBe("#/");
    expect(goTarget("G")).toBe("#/grades");
    expect(goTarget("r")).toBe("#/groups");
    expect(goTarget("x")).toBeNull();
  });
  it("ignores keys typed into fields", () => {
    expect(isTyping({ tagName: "INPUT" } as unknown as EventTarget)).toBe(true);
    expect(isTyping({ tagName: "textarea" } as unknown as EventTarget)).toBe(true);
    expect(isTyping({ tagName: "DIV", isContentEditable: true } as unknown as EventTarget)).toBe(true);
    expect(isTyping({ tagName: "BUTTON" } as unknown as EventTarget)).toBe(false);
    expect(isTyping(null)).toBe(false);
  });
  it("works on a Hebrew layout", () => {
    expect(keyLetter({ key: "ע", code: "KeyG" })).toBe("g");
    expect(keyLetter({ key: "ג", code: "KeyD" })).toBe("d");
    expect(isHelpKey({ key: ".", code: "Slash", shiftKey: true })).toBe(true);
    expect(isHelpKey({ key: ".", code: "Slash", shiftKey: false })).toBe(false);
  });
});
