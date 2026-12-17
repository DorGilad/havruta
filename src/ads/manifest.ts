/**
 * Client-side ad manager. Contextual matching happens on-device: we fetch one static
 * manifest (no user data in the request) and pick a campaign by course topic.
 */
import { getKV } from "../db/db";
import { parseJson } from "../lib/safe";

export interface Campaign {
  id: string;
  kind: "house" | "sponsored";
  topics: string[];
  lang: string[];
  sponsor?: string;
  title: Record<string, string>;
  body: Record<string, string>;
  url: string;
  cta: Record<string, string>;
}

const CACHE_KEY = "havruta.ads.manifest";
let memo: Promise<Campaign[]> | null = null;

export async function manifestUrl(): Promise<string> {
  return (await getKV<string>("settings.adManifestUrl", "")) || "./ads/manifest.json";
}

export function loadCampaigns(): Promise<Campaign[]> {
  memo ??= (async () => {
    try {
      const res = await fetch(await manifestUrl(), { cache: "no-cache" });
      if (!res.ok) throw new Error(String(res.status));
      const j = await res.json();
      localStorage.setItem(CACHE_KEY, JSON.stringify(j.campaigns));
      return j.campaigns as Campaign[];
    } catch {
      const cached = localStorage.getItem(CACHE_KEY);
      const list = parseJson<unknown>(cached, []);
      return Array.isArray(list) ? (list as Campaign[]) : [];
    }
  })();
  return memo;
}

const TOPIC_RULES: [string, RegExp][] = [
  ["cs", /(comput|program|software|algorithm|data|מחשב|תכנות|אלגורית|נתונים)/i],
  ["math", /(math|calculus|algebra|statistic|מתמטיקה|חדו"א|אלגברה|סטטיסטיקה|הסתברות)/i],
  ["engineering", /(engineer|physics|electr|mechan|הנדסה|פיזיקה|חשמל|מכונות)/i],
  ["law", /(law|legal|משפט)/i],
  ["business", /(business|econom|account|finance|management|כלכלה|חשבונאות|מימון|ניהול)/i],
  ["social", /(psycholog|sociolog|politic|פסיכולוג|סוציולוג|מדעי המדינה)/i],
  ["humanities", /(history|philosoph|literature|language|היסטוריה|פילוסופיה|ספרות|לשון)/i],
];

export function topicsFor(text: string): string[] {
  return TOPIC_RULES.filter(([, re]) => re.test(text)).map(([t]) => t);
}

/** Deterministic pick so the same slot does not flicker between renders. */
export function pickCampaign(all: Campaign[], context: string, lang: string, seed: number): Campaign | null {
  const topics = topicsFor(context);
  const eligible = all.filter((c) => c.lang.includes(lang));
  const matched = eligible.filter((c) => c.topics.some((t) => topics.includes(t)));
  const pool = matched.length ? matched : eligible.filter((c) => c.topics.includes("*"));
  return pool.length ? pool[Math.abs(seed) % pool.length] : null;
}
