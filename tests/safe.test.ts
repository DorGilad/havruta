import { describe, expect, it } from "vitest";
import { parseJson, safeHref } from "../src/lib/safe";

describe("safe links", () => {
  it("allows https, mailto and in-app routes only", () => {
    expect(safeHref("https://moodle.example/x?id=1")).toBe("https://moodle.example/x?id=1");
    expect(safeHref("mailto:ta@example.ac.il")).toBe("mailto:ta@example.ac.il");
    expect(safeHref("#/course/abc?tab=notes")).toBe("#/course/abc?tab=notes");
    for (const bad of ["javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,<script>", "vbscript:x", "file:///etc/passwd", "//evil.example", "http://x.example", 42, null])
      expect(safeHref(bad)).toBeUndefined();
    expect(safeHref("http://moodle.local/x", { allowHttp: true })).toBe("http://moodle.local/x");
    expect(safeHref("#\"><img src=x onerror=1>")).toBeUndefined();
  });
  it("parses JSON without throwing", () => {
    expect(parseJson('{"a":1}', null)).toEqual({ a: 1 });
    expect(parseJson("{broken", "fallback")).toBe("fallback");
    expect(parseJson(null, 7)).toBe(7);
  });
});
