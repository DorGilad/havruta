import { describe, expect, it } from "vitest";
import { decodeItem, encodeItem, fromFile, payloadFromHash, shareUrl, toFile } from "../src/share/codec";
import { LIMITS, scoreQuiz, validateShared, type SharedItem } from "../src/share/payload";

const deck: SharedItem = { v: 1, t: "deck", title: "מבני נתונים — עצים", course: "מבני נתונים 1", cards: [
  { f: "מה הגובה של עץ AVL עם $n$ צמתים?", b: "$O(\\log n)$" }, { f: "{{c1::Heap}} הוא עץ בינארי כמעט שלם", b: "" } ] };
const quiz: SharedItem = { v: 1, t: "quiz", title: "Quiz", qs: [
  { q: "2+2?", options: ["3", "4"], answer: 1, explain: "חיבור" }, { q: "בירת צרפת?", answer: "פריז", explain: "" } ] };
const sheet: SharedItem = { v: 1, t: "cheatsheet", title: "דף נוסחאות", cols: 3, pt: 8, dir: "rtl", titles: true,
  groups: [{ unit: "פרק 1", notes: [{ title: "נגזרות", body: "$$\\frac{d}{dx}x^n = nx^{n-1}$$\n```py\nprint(1)\n```" }] }] };

describe("share links", () => {
  it("round-trips all three kinds through a link", async () => {
    for (const item of [deck, quiz, sheet]) {
      const p = await encodeItem(item);
      expect(p[0]).toBe("z");
      expect(p).toMatch(/^[A-Za-z0-9_-]+$/);
      const url = shareUrl(p, "https://havruta-app.github.io/");
      expect(payloadFromHash(new URL(url).hash)).toBe(p);
      expect(await decodeItem(p)).toEqual(validateShared(item));
    }
  });
  it("compresses repetitive content well", async () => {
    const big: SharedItem = { v: 1, t: "deck", title: "x", cards: Array.from({ length: 100 }, (_, i) => ({ f: `שאלה מספר ${i} על מיון מהיר`, b: "תשובה ארוכה למדי שחוזרת על עצמה" })) };
    const p = await encodeItem(big);
    expect(p.length).toBeLessThan(JSON.stringify(big).length / 3);
  });
  it("rejects bad, unknown and oversized payloads", async () => {
    await expect(decodeItem("zAAAA")).rejects.toThrow();
    await expect(decodeItem("x" + "A".repeat(10))).rejects.toThrow("BAD_FORMAT");
    await expect(decodeItem("z<script>")).rejects.toThrow();
    await expect(decodeItem("j" + "A".repeat(LIMITS.maxEncodedChars + 1))).rejects.toThrow("TOO_LARGE");
    const enc = (o: unknown) => "j" + btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    await expect(decodeItem(enc({ v: 2, t: "deck", cards: [{ f: "a" }] }))).rejects.toThrow("BAD_ITEM");
    await expect(decodeItem(enc({ v: 1, t: "checklist" }))).rejects.toThrow("BAD_ITEM");
  });
  it("stops a decompression bomb at the size cap", async () => {
    // 2 MB of zeros compresses to a few KB; decoding must stop at 256 KB.
    const zeros = new Uint8Array(2 * 1024 * 1024).fill(48);
    const cs = new Blob([zeros]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    const packed = new Uint8Array(await new Response(cs).arrayBuffer());
    let s = ""; for (const b of packed) s += String.fromCharCode(b);
    const p = "z" + btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(p.length).toBeLessThan(20_000);
    await expect(decodeItem(p)).rejects.toThrow("TOO_LARGE");
  });
  it("validates and trims what it accepts", () => {
    const v = validateShared({ v: 1, t: "quiz", title: "t".repeat(500), qs: [{ q: "a", options: ["x", "y"], answer: 5 }, { q: "b", options: ["x", "y"], answer: 0, explain: "<img onerror=x>" }] });
    expect(v?.title.length).toBe(120);
    expect(v && v.t === "quiz" && v.qs.length).toBe(1); // the answer out of range is dropped
    expect(validateShared({ v: 1, t: "deck", cards: [{ f: "" }] })).toBeNull();
    expect(validateShared({ v: 1, t: "cheatsheet", cols: 9, pt: 50, groups: [{ notes: [{ body: "x" }] }] })).toMatchObject({ cols: 3, pt: 11, dir: "rtl" });
    expect(validateShared(null)).toBeNull();
  });
  it("reads and writes .havruta.json files", async () => {
    expect(await fromFile(toFile(deck))).toEqual(validateShared(deck));
    await expect(fromFile(new Blob([JSON.stringify(deck)]))).rejects.toThrow("BAD_ITEM"); // no wrapper
    await expect(fromFile(new Blob(["{oops"]))).rejects.toThrow("BAD_JSON");
  });
});

describe("quiz score", () => {
  it("counts choices and normalised short answers", () => {
    const qs = (quiz as Extract<SharedItem, { t: "quiz" }>).qs;
    expect(scoreQuiz(qs, [1, " פָּרִיז. "]).correct).toBe(2);
    expect(scoreQuiz(qs, [0, "לונדון"])).toEqual({ correct: 0, total: 2, right: [false, false] });
    expect(scoreQuiz(qs, [null, ""]).correct).toBe(0);
  });
});
