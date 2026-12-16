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
