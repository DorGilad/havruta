import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLiveQuery } from "dexie-react-hooks";
import QRCode from "qrcode";
import { db } from "../db/db";
import { vault } from "../crypto/vault";
import { INSTITUTIONS } from "../moodle/institutions";
import { connectAccount, syncAccount } from "../moodle/sync";
import { clearPair, makePairLink, newPairCode, notePairTry, openPairLink } from "../moodle/pairing";
import { Alert, Button, Card, Input, errMsg } from "./ui";
import { confetti, toast } from "./fx";
import { go } from "./hooks";

const SHOW_SECONDS = 120;

/** Computer side: show a QR code + a separate 6-digit code that hand the connections to a phone. */
export function PairPhoneCard() {
  const { t, i18n } = useTranslation();
  const accounts = useLiveQuery(() => db.accounts.toArray(), []) ?? [];
  const usable = accounts.filter((a) => a.status !== "expired");
  const [shown, setShown] = useState<{ qr: string; code: string } | null>(null);
  const [left, setLeft] = useState(0);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!shown) return;
    const id = setInterval(() => setLeft((s) => { if (s <= 1) { setShown(null); return 0; } return s - 1; }), 1000);
    return () => clearInterval(id);
  }, [shown]);

  async function show() {
    setErr("");
    try {
      const list = [];
      for (const a of usable) {
        const token = await vault.get(a.tokenRef);
        if (token) list.push({ institutionId: a.institutionId, siteUrl: a.siteUrl, token });
      }
      if (!list.length) throw new Error(t("pair.none"));
      const code = newPairCode();
      const link = await makePairLink(list, code, location.origin + location.pathname);
      const qr = await QRCode.toDataURL(link, { margin: 1, width: 520, errorCorrectionLevel: "L", color: { dark: "#1e3a5f", light: "#ffffff" } });
      setShown({ qr, code }); setLeft(SHOW_SECONDS);
    } catch (e) { setErr(errMsg(e)); }
  }

  const instName = (id: string) => INSTITUTIONS.find((i) => i.id === id)?.name[i18n.language as "he" | "en"] ?? id;

  return (
    <Card className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">📱 {t("pair.title")}</h2>
        <p className="text-sm text-slate-600">{t("pair.sub")}</p>
      </div>
      {!usable.length ? <p className="text-sm text-slate-500">{t("pair.none")}</p> : !shown ? (
        <>
          <p className="text-xs text-slate-500">{t("pair.willSend", { list: usable.map((a) => instName(a.institutionId)).join(" · ") })}</p>
          <Button type="button" onClick={show}>{t("pair.show")}</Button>
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
          <img src={shown.qr} alt={t("pair.qrAlt")} className="h-56 w-56 rounded-xl ring-1 ring-slate-200" />
          <div className="space-y-2 text-sm">
            <ol className="list-decimal space-y-1 ps-5">
              <li>{t("pair.step1")}</li>
              <li>{t("pair.step2")}</li>
              <li>{t("pair.step3")}</li>
            </ol>
            <p className="text-xs text-slate-500">{t("pair.codeLabel")}</p>
            <p dir="ltr" className="font-mono text-3xl font-bold tracking-[0.3em] text-brand-700">{shown.code.slice(0, 3)} {shown.code.slice(3)}</p>
            <p className="text-xs text-slate-500">{t("pair.hidesIn", { s: left })}</p>
            <Button type="button" variant="subtle" onClick={() => setShown(null)}>{t("pair.hide")}</Button>
          </div>
        </div>
      )}
      {err && <Alert tone="error">{err}</Alert>}
      <p className="text-xs text-slate-500">🔒 {t("pair.privacy")}</p>
    </Card>
  );
}

/** Phone side: the QR link was opened; ask for the code and connect every institution. */
export function PairReceive({ blob, onDone }: { blob: string; onDone: () => void }) {
  const { t } = useTranslation();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "error" | "info"; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    let list;
    try { list = await openPairLink(blob, code); }
    catch (e) {
      setBusy(false);
      if (errMsg(e) === "EXPIRED") { clearPair(); setMsg({ tone: "error", text: t("pair.expired") }); return; }
      const tries = notePairTry();
      setMsg({ tone: "error", text: tries >= 5 ? t("pair.tooMany") : t("pair.badCode") });
      if (tries >= 5) setTimeout(onDone, 2500);
      return;
    }
    let ok = 0, courses = 0;
    for (const a of list) {
      try {
        const acc = await connectAccount(a.institutionId, a.siteUrl, { token: a.token });
        ok++;
        try { courses += await syncAccount(acc); } catch (e) { console.warn("pair sync", e); }
      } catch (e) { console.warn("pair connect", e); }
    }
    clearPair(); setBusy(false);
    if (!ok) { setMsg({ tone: "error", text: t("pair.failed") }); return; }
    confetti({ y: 0.3 });
    toast(t("pair.done", { count: ok, courses }), 3500);
    onDone(); go("");
  }

  return (
    <Card className="mx-auto max-w-md space-y-4">
      <div className="text-center">
        <div className="text-4xl" aria-hidden>📲</div>
        <h1 className="text-xl font-bold">{t("pair.receiveTitle")}</h1>
        <p className="text-sm text-slate-600">{t("pair.receiveSub")}</p>
      </div>
      <form onSubmit={submit} className="space-y-3">
        <Input dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus aria-label={t("pair.codeLabel")}
          placeholder="123 456" className="text-center font-mono text-2xl tracking-[0.3em]" value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ""))} />
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <div className="flex gap-2">
          <Button type="submit" className="flex-1" disabled={busy || code.replace(/\D/g, "").length !== 6}>{busy ? t("pair.connecting") : t("pair.connect")}</Button>
          <Button type="button" variant="ghost" onClick={() => { clearPair(); onDone(); }}>{t("common.cancel")}</Button>
        </div>
      </form>
    </Card>
  );
}
