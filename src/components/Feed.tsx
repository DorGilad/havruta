import { Fragment, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLiveQuery } from "dexie-react-hooks";
import { db, getKV, setKV, type Post, type PostKind } from "../db/db";
import { createPost, subscribeCourse, upvote, verifyAsStaff } from "../social/nostr";
import { normaliseName } from "../moodle/roles";
import { saveToCloud } from "../cloud";
import { AdSlot } from "../ads/AdSlot";
import { Alert, Button, Input, Select, Textarea, errMsg, formatDate } from "./ui";

const KINDS: PostKind[] = ["summary", "question", "answer", "solution", "discussion"];
const AD_EVERY = 8;

/** `me.staffName` is set when I am teaching staff in this course (my Moodle full name). */
export function Feed({ courseHash, context, groupId, showAds = true, staffName }: { courseHash: string; context: string; groupId?: string; showAds?: boolean; staffName?: string }) {
  const { t, i18n } = useTranslation();
  const roster = useLiveQuery(() => getKV<string[]>(`roster.${courseHash}`, []), [courseHash]) ?? [];
  const isStaff = (name?: string) => !!name && roster.includes(normaliseName(name));
  const [filter, setFilter] = useState<PostKind | "all">("all");
  const [msg, setMsg] = useState("");
  const posts = useLiveQuery(
    () => db.posts.where("courseHash").equals(courseHash).filter((p) => !p.hidden && (groupId ? p.groupId === groupId : !p.groupId) && (filter === "all" || p.kind === filter)).reverse().sortBy("createdAt"),
    [courseHash, groupId, filter],
  );

  useEffect(() => {
    let close: (() => void) | undefined;
    subscribeCourse(courseHash).then((c) => (close = c)).catch((e) => console.warn(e));
    return () => close?.();
  }, [courseHash]);

  const sorted = posts?.slice().sort((a, b) => b.createdAt - a.createdAt) ?? [];

  return (
    <div className="space-y-4">
      <Composer courseHash={courseHash} groupId={groupId} staffName={staffName} />
      {!groupId && <p className="text-xs text-slate-500">{t("feed.publicNote")}</p>}
      <div className="flex flex-wrap gap-1">
        {(["all", ...KINDS] as const).map((k) => (
          <button key={k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1 text-xs ${filter === k ? "bg-brand-700 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>
            {k === "all" ? t("feed.all") : t(`feed.kind.${k}`)}
          </button>
        ))}
      </div>
      {msg && <Alert tone="info">{msg}</Alert>}
      {sorted.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">{t("feed.empty")}</p> : (
        <ul className="space-y-3">
          {sorted.map((p, i) => (
            <Fragment key={p.id}>
              <li><PostCard post={p} lang={i18n.language} onInfo={setMsg} isStaff={isStaff} myStaffName={staffName} /></li>
              {showAds && (i + 1) % AD_EVERY === 0 && <li><AdSlot context={context} seed={i} /></li>}
            </Fragment>
          ))}
        </ul>
      )}
    </div>
  );
}

function Composer({ courseHash, groupId, staffName }: { courseHash: string; groupId?: string; staffName?: string }) {
  const { t } = useTranslation();
  const [asStaff, setAsStaff] = useState(true);
  const [kind, setKind] = useState<PostKind>("question");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [unit, setUnit] = useState("");
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setErr("");
    try {
      await createPost({ courseHash, kind, title: title.trim() || undefined, body: body.trim(), tags: unit.trim() ? [unit.trim()] : [], authorName: (staffName && asStaff ? staffName : await getKV<string>("settings.displayName", "")) || undefined, groupId, staffName: staffName && asStaff ? staffName : undefined });
      setTitle(""); setBody(""); setUnit("");
    } catch (e) { setErr(errMsg(e)); }
  }

  return (
    <form onSubmit={submit} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap gap-2">
        <Select value={kind} onChange={(e) => setKind(e.target.value as PostKind)} className="w-auto" aria-label={t("feed.composer")}>
          {KINDS.map((k) => <option key={k} value={k}>{t(`feed.kind.${k}`)}</option>)}
        </Select>
        <Input placeholder={t("feed.titlePh")} value={title} onChange={(e) => setTitle(e.target.value)} className="flex-1" />
      </div>
      <Textarea rows={3} placeholder={t("feed.bodyPh")} value={body} onChange={(e) => setBody(e.target.value)} />
      {staffName && (
        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={asStaff} onChange={(e) => setAsStaff(e.target.checked)} />
          {t("roles.postAsStaff", { name: staffName })}
        </label>
      )}
      <div className="flex gap-2">
        <Input placeholder={t("feed.unitPh")} value={unit} onChange={(e) => setUnit(e.target.value)} className="flex-1" />
        <Button type="submit" disabled={!body.trim()}>{t("feed.post")}</Button>
      </div>
      {err && <Alert tone="error">{err}</Alert>}
    </form>
  );
}

function PostCard({ post, lang, onInfo, isStaff, myStaffName }: { post: Post; lang: string; onInfo: (s: string) => void; isStaff: (n?: string) => boolean; myStaffName?: string }) {
  const { t } = useTranslation();
  const authorIsStaff = isStaff(post.staffClaim);
  const verifiers = Object.values(post.staffVerifications ?? {}).filter((n) => isStaff(n));
  const iVerified = !!myStaffName && Object.values(post.staffVerifications ?? {}).includes(myStaffName);
  return (
    <article className={`rounded-xl border bg-white p-4 ${verifiers.length ? "border-emerald-300" : "border-slate-200"}`}>
      <header className="mb-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span className="rounded bg-brand-50 px-1.5 py-0.5 font-medium text-brand-700">{t(`feed.kind.${post.kind}`)}</span>
        <span>{post.authorName || `${t("feed.anonymous")} ${post.author.slice(0, 6)}`}</span>
        {authorIsStaff && <span className="rounded bg-violet-100 px-1.5 py-0.5 font-medium text-violet-800" title={t("roles.staffBadgeHint")}>🎓 {t("roles.staffBadge")}</span>}
        <span>·</span>
        <time>{formatDate(post.createdAt * 1000, lang)}</time>
        {post.tags.map((tag) => <span key={tag} className="rounded bg-slate-100 px-1.5">#{tag}</span>)}
        {post.pending && <span className="text-amber-700">{t("feed.pending")}</span>}
      </header>
      {verifiers.length > 0 && <div className="mb-1 text-xs font-medium text-emerald-700">✓ {t("roles.verifiedBy", { names: verifiers.join(", ") })}</div>}
      {post.title && <h3 className="font-semibold">{post.title}</h3>}
      <p className="prose-pre text-sm text-slate-800">{post.body}</p>
      <footer className="mt-2 flex flex-wrap gap-1">
        <Button variant={post.votedByMe ? "primary" : "subtle"} className="!px-2 !py-1 text-xs" onClick={() => upvote(post)}>▲ {t("feed.upvote")} {post.upvotes > 0 && post.upvotes}</Button>
        {myStaffName && !iVerified && (post.kind === "answer" || post.kind === "solution" || post.kind === "summary") && (
          <Button variant="subtle" className="!px-2 !py-1 text-xs" onClick={() => verifyAsStaff(post, myStaffName)}>✓ {t("roles.markVerified")}</Button>
        )}
        <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={async () => {
          try { const where = await saveToCloud(post.title ?? post.id.slice(0, 8), `# ${post.title ?? ""}\n\n${post.body}`); onInfo(t("cloud.savedTo", { name: where })); }
          catch (e) { onInfo(errMsg(e) === "NO_CLOUD" ? t("cloud.noCloud") : errMsg(e)); }
        }}>{t("cloud.save")}</Button>
        <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={() => db.posts.update(post.id, { hidden: true })}>{t("feed.hide")}</Button>
        <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={async () => {
          const list = await getKV<string[]>("moderation.blockedAuthors", []);
          await setKV("moderation.blockedAuthors", [...new Set([...list, post.author])]);
          await db.posts.where("courseHash").equals(post.courseHash).filter((p) => p.author === post.author).modify({ hidden: true });
        }}>{t("feed.block")}</Button>
      </footer>
    </article>
  );
}
