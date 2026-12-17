import { describe, expect, it, beforeEach } from "vitest";
import { _resetAnalyticsForTests, safeToCount, startAnalytics } from "../src/analytics";

const fakeDoc = () => { const added: any[] = []; return { added, doc: { createElement: () => { const el: any = { setAttribute(k: string, v: string) { el[k] = v; } }; return el; }, head: { append: (x: any) => added.push(x) } } as any }; };
const TOKEN = "0123456789abcdef0123456789abcdef";

describe("analytics guard", () => {
  beforeEach(() => _resetAnalyticsForTests());
  it("loads nothing without a token", () => {
    const f = fakeDoc();
    expect(startAnalytics(null, { hash: "" }, f.doc)).toBe(false);
    expect(f.added).toHaveLength(0);
  });
  it("never counts a visit that starts on a pairing, invite, admin or course link", () => {
    for (const h of ["#pair=abc", "#join=xyz", "#/admin", "#/course/il-tau:42:101"]) {
      expect(safeToCount(h)).toBe(false);
      const f = fakeDoc();
      expect(startAnalytics(TOKEN, { hash: h }, f.doc)).toBe(false);
      expect(f.added).toHaveLength(0);
    }
  });
  it("counts a plain home visit once, with spa off", () => {
    const f = fakeDoc();
    expect(startAnalytics(TOKEN, { hash: "#/" }, f.doc)).toBe(true);
    expect(JSON.parse(f.added[0]["data-cf-beacon"])).toEqual({ token: TOKEN, spa: false });
    expect(startAnalytics(TOKEN, { hash: "" }, f.doc)).toBe(false);
  });
});
