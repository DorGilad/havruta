/**
 * Removes personal details from student questions before they go to an AI provider:
 * emails, Israeli ID numbers, phone numbers, student numbers, URLs with query strings, and names
 * (the course's participants plus any the staff member adds). Runs only on this device.
 */
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
const PHONE = /(?<!\d)(?:\+?972[-\s]?|0)(?:[23489]|5\d|7\d)[-\s]?\d{3}[-\s]?\d{4}(?!\d)/g;
const ID9 = /(?<!\d)\d{9}(?!\d)/g;
const LONGNUM = /(?<!\d)\d{7,8}(?!\d)/g;
const URLQ = /https?:\/\/\S+\?\S+/g;

const norm = (s: string) => s.normalize("NFC").replace(/[\u0591-\u05C7]/g, "");
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Hebrew prefixes that can stick to a name: ה, ו, ל, ב, מ, ש, כ (one or two of them).
const HE_PREFIX = "(?:[והלבמשכ]{1,2})?";

export interface ScrubResult { text: string; counts: { email: number; phone: number; id: number; number: number; url: number; name: number } }

export function scrubPII(input: string, names: string[] = []): ScrubResult {
  const counts = { email: 0, phone: 0, id: 0, number: 0, url: 0, name: 0 };
  const sub = (re: RegExp, tag: string, key: keyof ScrubResult["counts"]) => (s: string) => s.replace(re, () => { counts[key]++; return tag; });
  let text = norm(input);
  text = sub(URLQ, "[link]", "url")(text);
  text = sub(EMAIL, "[email]", "email")(text);
  text = sub(PHONE, "[phone]", "phone")(text);
  text = sub(ID9, "[id]", "id")(text);
  text = sub(LONGNUM, "[number]", "number")(text);
  // Full names first, then each part of at least 2 letters, so "נועה כהן" and "נועה" both go.
  const parts = new Set<string>();
  for (const n of names) {
    const full = norm(n).trim().replace(/\s+/g, " ");
    if (full.length < 2) continue;
    parts.add(full);
    for (const p of full.split(" ")) if (p.length >= 2) parts.add(p);
  }
  const sorted = [...parts].sort((a, b) => b.length - a.length);
  if (sorted.length) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${HE_PREFIX}(?:${sorted.map(escape).join("|")})(?![\\p{L}\\p{N}])`, "giu");
    text = text.replace(re, (m) => { counts.name++; const pre = m.match(/^[והלבמשכ]{1,2}(?=\S)/u)?.[0] ?? ""; return sorted.some((n) => m.toLowerCase() === n.toLowerCase()) ? "[name]" : `${pre}[name]`; });
  }
  return { text, counts };
}

/** Split pasted text into separate questions: blank lines, numbered or bulleted lines. */
export function splitQuestions(text: string): string[] {
  const blocks = text.split(/\n\s*\n/).flatMap((b) => {
    const lines = b.split("\n");
    return lines.every((l) => !l.trim() || /^\s*(?:\d+[.)]|[-*•])\s+/.test(l)) ? lines : [b];
  });
  return blocks.map((q) => q.replace(/^\s*(?:\d+[.)]|[-*•])\s+/, "").trim()).filter((q) => q.length > 2).slice(0, 400);
}
