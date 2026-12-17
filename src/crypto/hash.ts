export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Normalise a Moodle shortname so the same course yields the same hash for every student. */
export function normaliseCode(s: string): string {
  return s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Deterministic course id shared by all students of the same course instance:
 * SHA-256("havruta:v1|institutionId|courseCode|semester").
 */
export function courseHash(institutionId: string, courseCode: string, semester: string): Promise<string> {
  return sha256Hex(`havruta:v1|${institutionId}|${normaliseCode(courseCode)}|${normaliseCode(semester)}`);
}

/** Moodle course start date -> academic semester label, e.g. 2026A / 2026B / 2026S. */
export function semesterFromStart(startUnix: number | undefined): string {
  if (!startUnix) return "unknown";
  const d = new Date(startUnix * 1000);
  const m = d.getUTCMonth() + 1;
  const y = d.getUTCFullYear();
  if (m >= 9 || m <= 1) return `${m <= 1 ? y - 1 : y}A`; // autumn (Israeli semester A)
  if (m >= 2 && m <= 6) return `${y - 1}B`;
  return `${y - 1}S`; // summer
}

/**
 * The course code without its semester, so the same course gets the same id every year.
 * Removes year and semester markers that Moodle short names often carry, e.g.
 * "234114-2025A", "Calculus 1 2024-25", "מבוא למדמ\"ח תשפ\"ו סמסטר א", "CS101_F24", "0368-1105 (אביב)".
 * Course numbers themselves are kept: a 4-digit number is only removed when it looks like a year.
 */
export function canonicalCode(shortname: string, rules: RegExp[] = []): string {
  let s = normaliseCode(shortname).replace(/[\u05f3\u2019]/g, "'").replace(/[\u05f4\u201c\u201d]/g, '"');
  for (const r of rules) s = s.replace(r, " ");
  const SEP = "(?<=^|[\\s_\\-./(\\[,])";
  const END = "(?=$|[\\s_\\-./)\\],])";
  const drop = (re: string) => { s = s.replace(new RegExp(`${SEP}(?:${re})${END}`, "giu"), " "); };
  // Hebrew year (תשפ"ו, תשפו, תשפ״ו) and semester words
  drop(`תש[א-ת]["']?[א-ת]`);
  drop(`(?:סמסטר|סמ'?)\\s*(?:א|ב|ג|קיץ|חורף|אביב)'?`);
  drop(`(?:חורף|אביב|קיץ)`);
  // English semester words, optionally with a year: "fall 2025", "spring", "semester a", "sem 2"
  drop(`(?:fall|autumn|winter|spring|summer)(?:\\s*(?:19|20)?\\d{2})?`);
  drop(`(?:semester|sem)\\s*(?:[abc12]|i{1,2})`);
  // Year with a semester letter: 2025a, 2025-a, 25a, a2025, f24, s25, w24
  drop(`(?:19|20)\\d{2}\\s*[-_]?\\s*[abcs]`);
  drop(`[abcs]\\s*[-_]?\\s*(?:19|20)\\d{2}`);
  drop(`[fswab]\\d{2}`);
  drop(`\\d{2}[abcs]`);
  // Academic year ranges and plain years: 2024-25, 2024/2025, 2025
  drop(`(?:19|20)\\d{2}\\s*[-/]\\s*(?:(?:19|20)?\\d{2})`);
  drop(`(?:19|20)\\d{2}`);
  s = s.replace(/[()[\]]/g, " ").replace(/[\s_\-./,]+/g, " ").trim();
  return s || normaliseCode(shortname);
}

/** Course id shared across semesters: SHA-256("havruta:course-v2|institutionId|canonical code"). */
export function courseKey(institutionId: string, code: string): Promise<string> {
  return sha256Hex(`havruta:course-v2|${institutionId}|${normaliseCode(code)}`);
}
