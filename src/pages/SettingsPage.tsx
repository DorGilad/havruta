import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LANGUAGES } from "../i18n";
import { db, exportSnapshot, getKV, importSnapshot, setKV } from "../db/db";
import { vault } from "../crypto/vault";
import { DEFAULT_LLM, MODELS, getLlmSettings, keyName, monthSpend, type LlmSettings, type Provider } from "../llm/client";
import { currentAccount, msalClientId, resetMsal, restoreVault, signIn, signOut, syncNow } from "../onedrive/graph";
import { DEFAULT_RELAYS } from "../social/nostr";
import { Alert, Button, Card, Field, Input, Select, Textarea, errMsg, formatDate } from "../components/ui";

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-bold">{t("settings.title")}</h1>
      <Card className="space-y-3">
        <Field label={t("settings.language")}>
          <Select value={i18n.language} onChange={(e) => i18n.changeLanguage(e.target.value)}>
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </Select>
        </Field>
        <KVInput k="settings.displayName" label={t("settings.displayName")} />
      </Card>
      <AiSettings />
      <OneDriveSettings />
      <Card className="space-y-3">
        <h2 className="font-semibold">{t("settings.network")}</h2>
        <RelaysInput />
        <KVInput k="settings.proxyUrl" label={t("settings.proxy")} ltr hint={t("common.optional")} />
        <KVInput k="settings.adManifestUrl" label={t("settings.ads")} ltr hint="./ads/manifest.json" />
      </Card>
      <DataSettings />
      <Card><h2 className="font-semibold">{t("settings.about")}</h2><p className="text-sm text-slate-600">{t("settings.aboutBody")}</p></Card>
    </div>
  );
}

function KVInput({ k, label, ltr, hint }: { k: string; label: string; ltr?: boolean; hint?: string }) {
  const [v, setV] = useState("");
  useEffect(() => { getKV<string>(k, "").then(setV); }, [k]);
  return <Field label={label} hint={hint}><Input dir={ltr ? "ltr" : undefined} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => setKV(k, v.trim())} /></Field>;
}

function RelaysInput() {
  const { t } = useTranslation();
  const [v, setV] = useState("");
  useEffect(() => { getKV<string[]>("settings.relays", DEFAULT_RELAYS).then((r) => setV(r.join("\n"))); }, []);
  return <Field label={t("settings.relays")}><Textarea dir="ltr" rows={3} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => setKV("settings.relays", v.split("\n").map((s) => s.trim()).filter((s) => s.startsWith("wss://")))} /></Field>;
}

function AiSettings() {
  const { t } = useTranslation();
  const [s, setS] = useState<LlmSettings>(DEFAULT_LLM);
  const [key, setKey] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [spent, setSpent] = useState(0);
  const [msg, setMsg] = useState("");

  useEffect(() => { getLlmSettings().then(setS); monthSpend().then(setSpent); }, []);
  useEffect(() => { vault.get(keyName(s.provider)).then((k) => setHasKey(!!k)); }, [s.provider]);

  const update = async (patch: Partial<LlmSettings>) => {
    const next = { ...s, ...patch };
    if (patch.provider) next.model = MODELS[patch.provider][0].id;
    setS(next);
    await setKV("settings.llm", next);
  };

  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">{t("settings.ai")}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("settings.provider")}>
          <Select value={s.provider} onChange={(e) => update({ provider: e.target.value as Provider })}>
            <option value="anthropic">Anthropic (Claude)</option>
            <option value="openai">OpenAI</option>
            <option value="gemini">Google Gemini</option>
          </Select>
        </Field>
        <Field label={t("settings.model")}>
          {s.provider === "anthropic" ? (
            <Select value={s.model} onChange={(e) => update({ model: e.target.value })}>
              {MODELS.anthropic.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </Select>
          ) : <Input dir="ltr" value={s.model} onChange={(e) => update({ model: e.target.value })} />}
        </Field>
      </div>
      <Field label={t("settings.apiKey")} hint={t("settings.keyHint")}>
        <div className="flex gap-2">
          <Input dir="ltr" type="password" autoComplete="off" placeholder={hasKey ? "••••••••" : ""} value={key} onChange={(e) => setKey(e.target.value)} />
          <Button onClick={async () => { if (!key.trim()) return; await vault.set(keyName(s.provider), key.trim()); setKey(""); setHasKey(true); setMsg(t("settings.keySaved")); }}>{t("common.save")}</Button>
          {hasKey && <Button variant="ghost" onClick={async () => { await vault.remove(keyName(s.provider)); setHasKey(false); }}>{t("common.delete")}</Button>}
        </div>
      </Field>
      <Field label={t("settings.budget")}>
        <Input type="number" min={0} step={1} value={s.monthlyBudgetUsd} onChange={(e) => update({ monthlyBudgetUsd: Number(e.target.value) })} />
      </Field>
      <p className="text-xs text-slate-500">{t("settings.spent", { amount: spent.toFixed(2) })}</p>
      {msg && <Alert tone="success">{msg}</Alert>}
    </Card>
  );
}

function OneDriveSettings() {
  const { t, i18n } = useTranslation();
  const [clientId, setClientId] = useState("");
  const [name, setName] = useState<string | null>(null);
  const [last, setLast] = useState(0);
  const [syncVault, setSyncVault] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  useEffect(() => {
    msalClientId().then(setClientId);
    currentAccount().then((a) => setName(a?.name ?? a?.username ?? null));
    getKV<number>("onedrive.lastSync", 0).then(setLast);
    getKV<boolean>("settings.syncVault", true).then(setSyncVault);
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ tone: "error", text: errMsg(e) }); } finally { setBusy(false); }
  };

  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">{t("settings.onedrive")}</h2>
      <Field label={t("settings.clientId")} hint={<>{t("settings.clientIdHint")} <code dir="ltr">{location.origin + location.pathname}</code></>}>
        <Input dir="ltr" value={clientId} onChange={(e) => setClientId(e.target.value)} onBlur={async () => { await setKV("settings.msalClientId", clientId.trim()); resetMsal(); }} />
      </Field>
      {name ? (
        <>
          <p className="text-sm">{t("settings.signedInAs", { name })}</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={syncVault} onChange={async (e) => { setSyncVault(e.target.checked); await setKV("settings.syncVault", e.target.checked); }} />{t("settings.syncVault")}</label>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => run(async () => { await syncNow(); setLast(Date.now()); setMsg({ tone: "success", text: t("common.done") }); })}>{busy ? t("common.syncing") : t("settings.syncNow")}</Button>
            <Button variant="subtle" disabled={busy} onClick={() => run(async () => { if (await restoreVault()) setMsg({ tone: "success", text: t("common.done") }); })}>{t("settings.restore")}</Button>
            <Button variant="ghost" onClick={() => run(async () => { await signOut(); setName(null); })}>{t("settings.signOut")}</Button>
          </div>
          {last > 0 && <p className="text-xs text-slate-500">{t("settings.lastSync", { date: formatDate(last, i18n.language) })}</p>}
        </>
      ) : (
        <Button disabled={!clientId || busy} onClick={() => run(async () => { const a = await signIn(); setName(a.name ?? a.username); })}>{t("settings.signIn")}</Button>
      )}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
    </Card>
  );
}

function DataSettings() {
  const { t } = useTranslation();
  const [msg, setMsg] = useState("");
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">{t("settings.data")}</h2>
      <div className="flex flex-wrap gap-2">
        <Button variant="subtle" onClick={async () => {
          const blob = new Blob([JSON.stringify({ snapshot: await exportSnapshot(), vault: await vault.exportBlob() })], { type: "application/json" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = `havruta-backup-${new Date().toISOString().slice(0, 10)}.json`;
          a.click();
          URL.revokeObjectURL(a.href);
        }}>{t("settings.export")}</Button>
        <label className="inline-flex cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-slate-50">
          {t("settings.import")}
          <input type="file" accept="application/json" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try { const j = JSON.parse(await f.text()); await importSnapshot(j.snapshot ?? j); setMsg(t("settings.imported")); } catch (err) { setMsg(errMsg(err)); }
          }} />
        </label>
        <Button variant="danger" onClick={async () => { if (confirm(t("settings.wipeAllConfirm"))) { await db.delete(); localStorage.clear(); location.reload(); } }}>{t("settings.wipeAll")}</Button>
      </div>
      {msg && <Alert tone="info">{msg}</Alert>}
    </Card>
  );
}
