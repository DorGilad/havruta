/** Strict checks for the static ads manifest the owner edits in the admin panel. */
import type { Campaign } from "./manifest";

export const ALLOWED_TOPICS = ["*", "cs", "math", "engineering", "law", "business", "social", "humanities"];
const HTML = /<[a-z!/?]|javascript:|on\w+\s*=/i;

export function validateCampaign(c: Partial<Campaign>): string[] {
  const e: string[] = [];
  if (!c.id || !/^[a-z0-9-]{2,40}$/.test(c.id)) e.push("id");
  if (c.kind !== "house" && c.kind !== "sponsored") e.push("kind");
  if (c.kind === "sponsored" && !(c.sponsor ?? "").trim()) e.push("sponsor");
  if (!Array.isArray(c.topics) || !c.topics.length || c.topics.some((t) => !ALLOWED_TOPICS.includes(t))) e.push("topics");
  for (const f of ["title", "body", "cta"] as const) {
    for (const lang of ["he", "en"]) {
      const v = c[f]?.[lang];
      if (!v || !v.trim()) e.push(`${f}.${lang}`);
      else if (HTML.test(v)) e.push(`${f}.${lang}:html`);
      else if (v.length > (f === "body" ? 160 : 60)) e.push(`${f}.${lang}:long`);
    }
  }
  const url = c.url ?? "";
  if (!url.startsWith("#/")) {
    try { if (new URL(url).protocol !== "https:") e.push("url"); } catch { e.push("url"); }
  }
  if (c.sponsor && HTML.test(c.sponsor)) e.push("sponsor:html");
  return e;
}

export function validateManifest(m: unknown): { ok: boolean; errors: Record<string, string[]> } {
  const errors: Record<string, string[]> = {};
  const list = (m as { campaigns?: unknown })?.campaigns;
  if ((m as { version?: unknown })?.version !== 1 || !Array.isArray(list)) return { ok: false, errors: { manifest: ["shape"] } };
  const seen = new Set<string>();
  list.forEach((c: Partial<Campaign>, i) => {
    const errs = validateCampaign(c);
    if (c.id && seen.has(c.id)) errs.push("duplicate");
    if (c.id) seen.add(c.id);
    if (errs.length) errors[c.id || `#${i}`] = errs;
  });
  return { ok: !Object.keys(errors).length, errors };
}
