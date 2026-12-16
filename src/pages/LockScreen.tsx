import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { vault } from "../crypto/vault";
import { Alert, Button, Card, Field, Input, errMsg } from "../components/ui";
import { PROVIDERS, restoreVault, setActiveProvider, type CloudProvider } from "../cloud";
import { providerLabel } from "../components/CloudSettings";
import { setKV } from "../db/db";
import { Welcome } from "./Welcome";

export function LockScreen() {
  const { t } = useTranslation();
  const [exists, setExists] = useState<boolean | null>(null);
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [restorable, setRestorable] = useState<CloudProvider[]>([]);
  const [showRestore, setShowRestore] = useState(false);
  const [started, setStarted] = useState(false);
  const [name, setName] = useState("");

  useEffect(() => {
    vault.exists().then(setExists);
    Promise.all(PROVIDERS.map(async (p) => ((await p.available()) ? p : null))).then((l) => setRestorable(l.filter((p): p is CloudProvider => !!p)));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (pin.length < 6) return setErr(t("lock.tooShort"));
    if (!exists && pin !== pin2) return setErr(t("lock.mismatch"));
    setBusy(true);
    try {
      if (exists) await vault.unlock(pin);
      else {
        await vault.create(pin);
        if (name.trim()) await setKV("settings.displayName", name.trim().slice(0, 60));
      }
    } catch (e) {
      setErr(errMsg(e) === "BAD_PIN" ? t("lock.bad") : errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function restore(p: CloudProvider) {
    setErr("");
    try {
      if (!(await p.connected())) await p.connect();
      await setActiveProvider(p.id);
      if (await restoreVault(p)) setExists(true);
      else setErr(t("cloud.nothingToRestore", { name: providerLabel(p, t) }));
    } catch (e) { setErr(errMsg(e)); }
  }

  if (exists === null) return null;
  if (!exists && !started) return <Welcome onStart={() => { setStarted(true); scrollTo(0, 0); }} />;
  return (
    <div className="mx-auto max-w-md pt-8">
      <div className="mb-6 text-center">
        <img src="./favicon.svg" alt="" className="mx-auto mb-3 h-14 w-14" />
        <h1 className="text-2xl font-bold text-brand-700">{t("app.name")}</h1>
        <p className="text-slate-600">{t("app.tagline")}</p>
      </div>
      <Card>
        <form onSubmit={submit} className="space-y-4">
          <h2 className="text-lg font-semibold">{exists ? t("lock.unlockTitle") : t("lock.createTitle")}</h2>
          {!exists && <p className="text-sm text-slate-600">{t("lock.createBody")}</p>}
          <Field label={t("lock.pin")}><Input type="password" autoComplete={exists ? "current-password" : "new-password"} value={pin} onChange={(e) => setPin(e.target.value)} autoFocus /></Field>
          {!exists && <Field label={t("lock.confirm")}><Input type="password" autoComplete="new-password" value={pin2} onChange={(e) => setPin2(e.target.value)} /></Field>}
          {!exists && <Field label={t("lock.displayName")} hint={t("lock.displayNameHint")}><Input autoComplete="nickname" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></Field>}
          {err && <Alert tone="error">{err}</Alert>}
          <Button type="submit" disabled={busy} className="w-full">{busy ? t("common.loading") : exists ? t("lock.unlock") : t("lock.create")}</Button>
          {!exists && restorable.length > 0 && (!showRestore
            ? <Button type="button" variant="subtle" className="w-full" onClick={() => setShowRestore(true)}>{t("lock.restore")}</Button>
            : <div className="grid gap-2 sm:grid-cols-2">{restorable.map((p) => <Button key={p.id} type="button" variant="subtle" onClick={() => restore(p)}>{providerLabel(p, t)}</Button>)}</div>)}
          {exists && (
            <button type="button" className="w-full text-center text-xs text-slate-500 hover:underline"
              onClick={async () => { if (confirm(t("lock.wipeConfirm"))) { await vault.wipe(); setExists(false); } }}>
              {t("lock.wipe")}
            </button>
          )}
        </form>
      </Card>
    </div>
  );
}
