/**
 * CSV for spreadsheets. Starts with a UTF-8 byte order mark so Excel opens Hebrew correctly, uses CRLF,
 * quotes fields that need it, and defuses formula injection: a text cell starting with = + - @ (or a tab
 * or carriage return) gets a leading apostrophe, so a course name like "=HYPERLINK(...)" stays text.
 * Real numbers are written as numbers, so a negative delta is still a number.
 */
export const BOM = "\uFEFF";

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: unknown[][]): string {
  return BOM + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function downloadText(name: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
