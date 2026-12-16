import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLiveQuery } from "dexie-react-hooks";
import QRCode from "qrcode";
import { db, type Group } from "../db/db";
import { createGroup, inviteLink } from "../social/groups";
import { Feed } from "../components/Feed";
import { StudyRoomCard } from "../components/StudyRoom";
import { Button, Card, Field, Input, Select } from "../components/ui";
import { go } from "../components/hooks";

export function GroupsPage({ groupId }: { groupId?: string }) {
  const { t } = useTranslation();
  const groups = useLiveQuery(() => db.groups.toArray(), []);
  const courses = useLiveQuery(() => db.courses.toArray(), []);
  const [name, setName] = useState("");
  const [courseHash, setCourseHash] = useState("");
  const current = groups?.find((g) => g.id === groupId);

  if (current) return <GroupView g={current} courseName={courses?.find((c) => c.courseHash === current.courseHash)?.fullname ?? ""} />;
  // (staff features in groups use the same course role; see GroupView)

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_320px]">
      <div className="space-y-3">
        <h1 className="text-xl font-bold">{t("groups.title")}</h1>
        {!groups?.length ? <p className="text-sm text-slate-500">{t("groups.empty")}</p> : groups.map((g) => (
          <a key={g.id} href={`#/groups/${g.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 hover:border-brand-600">
            <div className="font-semibold">{g.name}</div>
            <div className="text-xs text-slate-500">{courses?.find((c) => c.courseHash === g.courseHash)?.fullname}</div>
          </a>
        ))}
      </div>
      <Card>
        <form className="space-y-3" onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim() || !courseHash) return;
          const g = await createGroup(name.trim(), courseHash);
          setName("");
          go(`groups/${g.id}`);
        }}>
          <h2 className="font-semibold">{t("groups.create")}</h2>
          <Field label={t("groups.name")}><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label={t("groups.course")}>
            <Select required value={courseHash} onChange={(e) => setCourseHash(e.target.value)}>
              <option value="" />
              {courses?.map((c) => <option key={c.id} value={c.courseHash}>{c.fullname}</option>)}
            </Select>
          </Field>
          <Button type="submit">{t("groups.create")}</Button>
        </form>
      </Card>
    </div>
  );
}

function GroupView({ g, courseName }: { g: Group; courseName: string }) {
  const { t } = useTranslation();
  const staffName = useLiveQuery(async () => {
    const c = await db.courses.where("courseHash").equals(g.courseHash).first();
    if (c?.role !== "staff") return undefined;
    return (await db.accounts.get(c.accountId))?.fullname;
  }, [g.courseHash]);
  const link = inviteLink(g);
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => { QRCode.toDataURL(link, { margin: 1, width: 220 }).then(setQr); }, [link]);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-3">
        <a href="#/groups" className="text-sm text-brand-700 hover:underline">← {t("common.back")}</a>
        <h1 className="text-xl font-bold">{g.name}</h1>
        <p className="text-xs text-slate-500">{courseName}</p>
        <StudyRoomCard group={g} staffName={staffName} />
        <Feed courseHash={g.courseHash} groupId={g.id} context={courseName} showAds={false} staffName={staffName} />
      </div>
      <Card className="h-fit space-y-3">
        <h2 className="font-semibold">{t("groups.invite")}</h2>
        {qr && <img src={qr} alt={t("groups.invite")} className="mx-auto rounded-lg" />}
        <Input dir="ltr" readOnly value={link} onFocus={(e) => e.target.select()} />
        <Button variant="subtle" onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); }}>{copied ? t("common.copied") : t("common.copy")}</Button>
        <p className="text-xs text-slate-500">{t("groups.inviteNote")}</p>
        <Button variant="danger" onClick={async () => { await db.groups.delete(g.id); go("groups"); }}>{t("groups.leave")}</Button>
      </Card>
    </div>
  );
}
