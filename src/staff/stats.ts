/** Class statistics for teaching staff, computed on this device from grades already fetched. */
export interface Summary { n: number; missing: number; mean: number; median: number; std: number; q1: number; q3: number; iqr: number; min: number; max: number }

/** Quantile with linear interpolation between the closest ranks (the common "type 7" method). */
export function quantile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN;
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h), hi = Math.ceil(h);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo);
}

export function summarize(values: (number | null | undefined)[]): Summary {
  const xs = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v)).sort((a, b) => a - b);
  const missing = values.length - xs.length;
  const n = xs.length;
  if (!n) return { n, missing, mean: NaN, median: NaN, std: NaN, q1: NaN, q3: NaN, iqr: NaN, min: NaN, max: NaN };
  const mean = xs.reduce((s, v) => s + v, 0) / n;
  // Sample standard deviation (n − 1); one grade has no spread.
  const std = n > 1 ? Math.sqrt(xs.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1)) : 0;
  const q1 = quantile(xs, 0.25), q3 = quantile(xs, 0.75);
  return { n, missing, mean, median: quantile(xs, 0.5), std, q1, q3, iqr: q3 - q1, min: xs[0], max: xs[n - 1] };
}

/** Grades to percent of the item's range, so items graded out of 10 and out of 100 compare. */
export const toPercent = (v: number, min = 0, max = 100) => (max > min ? ((v - min) / (max - min)) * 100 : NaN);

/** Numbers pasted from a spreadsheet column: one per line or separated by commas/tabs; blanks count as missing. */
export function parseGradeColumn(text: string): (number | null)[] {
  return text.split(/\r?\n/).flatMap((line) => line.split(/[\t,;]/)).map((s) => s.trim()).filter((s, i, arr) => s !== "" || i < arr.length - 1)
    .map((s) => { if (s === "" || s === "-" ) return null; const v = Number(s.replace(/[^\d.-]/g, "")); return Number.isFinite(v) && s.replace(/[^\d]/g, "") !== "" ? v : null; });
}
