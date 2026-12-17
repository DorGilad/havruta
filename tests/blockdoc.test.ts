import { describe, expect, it } from "vitest";
import { between, edit, emptyDoc, merge, toText, sanitizeDoc, type BlockDoc } from "../src/social/blockdoc";

let n = 0;
const id = () => `b${++n}`;

describe("order keys", () => {
  it("always fit between", () => {
    const ks = ["", "1", "i", "i0i", "z", "zz"];
    for (const a of ks) for (const b of ks) if (!b || a < b) { const m = between(a, b); expect(m > a).toBe(true); if (b) expect(m < b).toBe(true); }
    let lo = "", hi = "1";
    for (let i = 0; i < 50; i++) { const m = between(lo, hi); expect(m > lo && m < hi).toBe(true); hi = m; }
  });
});

describe("room notes merge", () => {
  it("one peer: text round-trips through edits", () => {
    let d = edit(emptyDoc(), "a\nb\nc", "A", id);
    d = edit(d, "a\nB\nc\nd", "A", id);
    expect(toText(d)).toBe("a\nB\nc\nd");
    d = edit(d, "c\nd", "A", id);
    expect(toText(d)).toBe("c\nd");
  });

  it("three peers editing different lines at once lose nothing, in any merge order", () => {
    const base = edit(emptyDoc(), "כותרת\nשורה 1\nשורה 2\nשורה 3", "A", id);
    const a = edit(base, "כותרת\nשורה 1 – עודכן ע״י A\nשורה 2\nשורה 3", "A", id);
    const b = edit(base, "כותרת\nשורה 1\nשורה 2\nחדש מ-B\nשורה 3", "B", id);
    const c = edit(base, "כותרת\nשורה 1\nשורה 2", "C", id);
    const orders: BlockDoc[][] = [[a, b, c], [c, b, a], [b, a, c], [c, a, b]];
    const results = orders.map(([x, y, z]) => toText(merge(merge(x, y), z)));
    expect(new Set(results).size).toBe(1);
    expect(results[0]).toBe("כותרת\nשורה 1 – עודכן ע״י A\nשורה 2\nחדש מ-B");
  });

  it("the same line edited by two peers: one deterministic winner on every peer", () => {
    const base = edit(emptyDoc(), "x", "A", id);
    const a = edit(base, "from A", "A", id), b = edit(base, "from B", "B", id);
    expect(toText(merge(a, b))).toBe(toText(merge(b, a)));
    expect(toText(merge(a, b))).toBe("from B");
  });

  it("merge is idempotent and a deleted line stays deleted", () => {
    const base = edit(emptyDoc(), "keep\ndrop", "A", id);
    const a = edit(base, "keep", "A", id);
    const m = merge(merge(a, base), base);
    expect(toText(m)).toBe("keep");
    expect(merge(m, m)).toEqual(m);
  });

  it("after merging, the next edit builds on the merged clock", () => {
    const base = edit(emptyDoc(), "a", "A", id);
    const b = edit(base, "a\nb", "B", id);
    const m = merge(base, b);
    const a2 = edit(m, "a\nb\nc", "A", id);
    expect(a2.clock).toBeGreaterThan(b.clock);
    expect(toText(a2)).toBe("a\nb\nc");
  });

  it("sanitizes what arrives over the wire", () => {
    expect(sanitizeDoc({ blocks: { x: { id: "x", text: "ok", pos: "i", clock: 1, peer: "A" }, y: { id: "y", text: 3, pos: "i", clock: 1, peer: "A" }, z: { id: "q", text: "", pos: "i", clock: 1, peer: "" } }, clock: 1 })?.blocks)
      .toEqual({ x: { id: "x", text: "ok", pos: "i", clock: 1, peer: "A", deleted: undefined } });
    expect(sanitizeDoc({ blocks: { x: { id: "x", text: "a", pos: "<script>", clock: 1, peer: "A" } }, clock: 1 })?.blocks).toEqual({});
    expect(sanitizeDoc("nope")).toBeNull();
  });
});

describe("typing while others edit", () => {
  it("an edit made against an older base keeps lines that arrived meanwhile", () => {
    const base = edit(emptyDoc(), "a\nb", "A", id);
    const remote = merge(base, edit(base, "a\nb\nfrom B", "B", id));
    // A typed on the old base: changed "a" to "A!" and never saw "from B".
    const mine = edit({ ...base, clock: Math.max(base.clock, remote.clock) }, "A!\nb", "A", id);
    expect(toText(merge(remote, mine))).toBe("A!\nb\nfrom B");
  });
});
