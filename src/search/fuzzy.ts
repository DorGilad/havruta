/**
 * Bilingual fuzzy matching for the command palette. Pure and synchronous.
 * Hebrew: niqqud and cantillation marks are dropped, geresh / gershayim / quotes are ignored and
 * final letters (ך ם ן ף ץ) match their regular forms, so "חדוא" finds 'חדו"א' and "מבחן" finds "מִבְחָן".
 * Latin: case-insensitive, accents dropped.
 */
const FINALS: Record<string, string> = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" };

export function normalize(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u0591-\u05C7]/g, "")
    .toLowerCase()
    .replace(/[ךםןףץ]/g, (c) => FINALS[c])
    .replace(/['"`׳״’‘“”]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Score one query token against normalized text: higher is better, 0 is no match. */
function tokenScore(tok: string, text: string): number {
  if (!tok) return 1;
  const at = text.indexOf(tok);
  if (at === 0) return 100;
  if (at > 0) return text[at - 1] === " " ? 80 : 50;
  // Letters in order inside one stretch that starts a word ("algb" finds "algebra"), so a long
  // title does not match just because it happens to contain the letters somewhere.
  for (let start = text.indexOf(tok[0]); start >= 0; start = text.indexOf(tok[0], start + 1)) {
    if (start > 0 && text[start - 1] !== " ") continue;
    const end = Math.min(text.length, start + Math.ceil(tok.length * 2.5));
    let i = 0, gaps = 0, last = -1;
    for (let j = start; j < end && i < tok.length; j++) {
      if (text[j] === tok[i]) { if (last >= 0 && j - last > 1) gaps++; last = j; i++; }
    }
    if (i === tok.length) return Math.max(5, 30 - gaps * 4);
  }
  return 0;
}

/** Every query word has to match. Earlier and tighter matches rank higher; shorter titles win ties. */
export function score(query: string, title: string, extra = ""): number {
  const q = normalize(query).split(" ").filter(Boolean);
  if (!q.length) return 1;
  const t = normalize(title), x = normalize(extra);
  let total = 0;
  for (const tok of q) {
    const s = Math.max(tokenScore(tok, t), tokenScore(tok, x) * 0.6);
    if (!s) return 0;
    total += s;
  }
  return total - Math.min(t.length, 80) / 100;
}

export interface Searchable { id: string; title: string; extra?: string }

export function rank<T extends Searchable>(query: string, items: T[], limit = 30): T[] {
  if (!query.trim()) return items.slice(0, limit);
  return items
    .map((it) => ({ it, s: score(query, it.title, it.extra) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((r) => r.it);
}
