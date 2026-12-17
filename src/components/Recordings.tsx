import { useLiveQuery } from "dexie-react-hooks";
import { useTranslation } from "react-i18next";
import { getKV, type Account } from "../db/db";
import { coursePageUrl, courseToolsUrl, findRecordings, type SectionLike } from "../moodle/recordings";
import { safeHref } from "../lib/safe";

interface BlockInfo { hasBlock: boolean; links: { title: string; href: string }[] }

/** "Recordings and videos" at the top of a course's materials: Panopto, Zoom, Kaltura, YouTube and other video links, video files and the Panopto block. */
export function Recordings({ courseId, moodleId, sections, account }: { courseId: string; moodleId: number; sections: SectionLike[]; account?: Account }) {
  const { t } = useTranslation();
  const block = useLiveQuery(() => getKV<BlockInfo | null>(`recBlocks.${courseId}`, null), [courseId]);
  const found = findRecordings(sections);
  const site = account?.siteUrl;
  const link = (href: string, label: string, sub?: string, key?: string, host?: string) => {
    const safe = safeHref(href, { allowHttp: true });
    return safe ? (
      <li key={key ?? href}>
        <a href={safe} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-2 rounded-xl px-2 py-1.5 text-sm hover:bg-white">
          <span aria-hidden>▶️</span>
          <span className="min-w-0 flex-1"><span className="font-medium text-slate-800">{label}</span>{host && <span className="ms-2 rounded-full bg-violet-100 px-1.5 py-0.5 text-[11px] text-violet-800">{host === "video" ? t("rec.videoFile") : host}</span>}{sub && <span className="ms-2 text-xs text-slate-500">{sub}</span>}</span>
          <span aria-hidden className="text-slate-400">↗</span>
        </a>
      </li>
    ) : null;
  };

  if (!found.length && !block?.hasBlock) {
    if (!site) return null;
    return (
      <p className="text-xs text-slate-500">
        🎥 {t("rec.lookingFor")}{" "}
        <a className="text-brand-700 hover:underline" href={coursePageUrl(site, moodleId)} target="_blank" rel="noopener noreferrer">{t("rec.coursePage")}</a>
        {" · "}
        <a className="text-brand-700 hover:underline" href={courseToolsUrl(site, moodleId)} target="_blank" rel="noopener noreferrer">{t("rec.tools")}</a>
      </p>
    );
  }

  return (
    <section className="rounded-2xl bg-violet-50 p-4 ring-1 ring-violet-200" aria-labelledby={`rec-${courseId}`}>
      <h2 id={`rec-${courseId}`} className="flex items-center gap-2 font-semibold text-violet-900">🎥 {t("rec.title")}</h2>
      <ul className="mt-2 space-y-0.5">
        {found.map((r) => link(r.href, r.name, r.section, r.id, r.host))}
        {block?.links.map((l) => link(l.href, l.title, t("rec.fromBlock")))}
        {block?.hasBlock && !block.links.length && site && link(coursePageUrl(site, moodleId), t("rec.blockOpen"), t("rec.fromBlock"), "block")}
      </ul>
      <p className="mt-2 text-xs text-violet-900/70">{t("rec.hint")}</p>
    </section>
  );
}
