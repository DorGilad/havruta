/**
 * Lecture recordings (mostly Panopto) in a Moodle course. Pure functions, tested in tests/recordings.test.ts.
 *
 * Panopto shows up in Moodle in three ways:
 * 1. An activity or link inside a section (an LTI "external tool", a URL resource, or the Panopto
 *    activity plugins). core_course_get_contents already returns these.
 * 2. The Panopto block on the course page (often shown as its own button or area). core_block_get_course_blocks
 *    tells whether it is there, and its content sometimes includes the direct link to the course's folder.
 * 3. An external tool placed in the course menu (Moodle 4.3+), listed on the course's "LTI External tools" page.
 *
 * Opening goes through the browser: Moodle refuses automatic login for anything but its own app, so an
 * LTI link logs in to Panopto with the Moodle session in this browser (one Moodle sign-in if needed).
 */
export interface ModuleLike { id: number; name: string; modname: string; url?: string; files?: { fileurl: string }[] }
export interface SectionLike { name: string; modules: ModuleLike[] }
export interface Recording { id: string; name: string; href: string; section: string; direct: boolean; panopto: boolean }

const PANOPTO = /panopto|פנופטו/i;
const RECORDING = /recording|הקלט|lecture capture|צילומי הרצא/i;
const LINK_MODS = new Set(["lti", "url", "page", "panopto", "panoptosubmission", "zoom", "kalvidres"]);

const isHttp = (u?: string) => !!u && /^https?:\/\//i.test(u);
/** The external address of a URL resource; Moodle adds its token to file links, never to these. */
const externalOf = (m: ModuleLike) => m.files?.map((f) => f.fileurl).find((u) => isHttp(u) && !/\/webservice\/pluginfile\.php|\/pluginfile\.php/.test(u));

export function findRecordings(sections: SectionLike[]): Recording[] {
  const out: Recording[] = [];
  for (const s of sections) for (const m of s.modules) {
    const ext = externalOf(m);
    const text = `${m.name} ${m.url ?? ""} ${ext ?? ""} ${m.modname}`;
    const panopto = PANOPTO.test(text) || m.modname.startsWith("panopto");
    if (!panopto && !(RECORDING.test(m.name) && LINK_MODS.has(m.modname))) continue;
    const direct = !!ext && (PANOPTO.test(ext) || !panopto);
    const href = direct ? ext! : m.url;
    if (!isHttp(href)) continue;
    out.push({ id: `m${m.id}`, name: m.name, href: href!, section: s.name, direct, panopto });
  }
  return out;
}

export interface BlockLike { name?: string; blockname?: string; contents?: { title?: string; content?: string } }

/** Panopto links in the course blocks: whether the block is there, and any direct links in its content. */
export function panoptoFromBlocks(blocks: BlockLike[]): { hasBlock: boolean; links: { title: string; href: string }[] } {
  const pano = blocks.filter((b) => PANOPTO.test(`${b.name ?? ""} ${b.blockname ?? ""} ${b.contents?.title ?? ""}`));
  const links: { title: string; href: string }[] = [];
  const seen = new Set<string>();
  for (const b of pano) {
    const html = b.contents?.content ?? "";
    for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      const href = m[1].replace(/&amp;/g, "&");
      if (!isHttp(href) || !PANOPTO.test(href) || seen.has(href)) continue;
      seen.add(href);
      links.push({ title: m[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() || "Panopto", href });
    }
  }
  return { hasBlock: pano.length > 0, links: links.slice(0, 10) };
}

/** The course page in Moodle, and its "LTI External tools" page (tools placed in the course menu, Moodle 4.3+). */
export const coursePageUrl = (site: string, moodleId: number) => `${site.replace(/\/+$/, "")}/course/view.php?id=${moodleId}`;
export const courseToolsUrl = (site: string, moodleId: number) => `${site.replace(/\/+$/, "")}/mod/lti/coursetools.php?id=${moodleId}`;
