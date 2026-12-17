import { describe, expect, it } from "vitest";
(globalThis as any).__APP_VERSION__ = "test";
const { debugInfo, ISSUES_URL, INSTAGRAM_URL } = await import("../src/components/StuckHelp");

describe("help dialog details", () => {
  it("keeps only safe fields", () => {
    const s = debugInfo({ institution: "il-tau", method: "copy-link", lang: "he", standalone: false,
      ua: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36" });
    expect(s).toContain("institution: il-tau");
    expect(s).toContain("connection: copy-link");
    expect(s).toContain("Chrome 131 · Android");
  });
  it("drops anything that is not a plain id", () => {
    const s = debugInfo({ institution: "https://moodle.tau.ac.il/2026?token=abc123", method: "moodlemobile://token=c2VjcmV0", lang: "he" });
    expect(s).not.toMatch(/token|abc123|c2VjcmV0|moodle\.tau/);
    expect(s).toContain("institution: —");
  });
  it("names in-app browsers and points to the right places", () => {
    expect(debugInfo({ ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) AppleWebKit Instagram 300.0 Version/18.0 Mobile Safari" })).toContain("(in-app) · iOS");
    expect(INSTAGRAM_URL).toBe("https://www.instagram.com/havrutaapp/");
    expect(ISSUES_URL).toBe("https://github.com/havruta-app/havruta-app.github.io/issues/new");
  });
});
