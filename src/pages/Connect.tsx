import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { INSTITUTIONS, resolveBaseUrl } from "../moodle/institutions";
import { connectAccount, syncAccount } from "../moodle/sync";
import { MoodleError } from "../moodle/client";
import { detectExtension, ExtensionTokenError, requestTokenViaExtension } from "../moodle/extension";
import { Alert, Button, Card, Field, Input, Select, Tabs, errMsg } from "../components/ui";
import { go } from "../components/hooks";
import { confetti, toast } from "../components/fx";
import { takeReconnect } from "../components/syncErrors";

export function Connect() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as "he" | "en";
  const [instId, setInstId] = useState(INSTITUTIONS[0].id);
  const inst = INSTITUTIONS.find((i) => i.id === instId);
  const [siteUrl, setSiteUrl] = useState(resolveBaseUrl(INSTITUTIONS[0]));
  const [method, setMethod] = useState<"password" | "token">(INSTITUTIONS[0].auth.includes("password") ? "password" : "token");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "error" | "success" | "info"; text: string } | null>(null);
  const [hasExt, setHasExt] = useState(false);
  useEffect(() => { detectExtension().then(setHasExt); }, []);
  // Reconnecting an account whose token expired: same institution and address, nothing to choose.
  useEffect(() => {
    const r = takeReconnect();
    if (!r) return;
    const known = INSTITUTIONS.find((i) => i.id === r.institutionId);
    if (known) choose(known.id); else setInstId("custom");
    setSiteUrl(r.siteUrl);
    setMsg({ tone: "info", text: t("sync.reconnecting", { site: new URL(r.siteUrl).host }) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const byCountry = useMemo(() => {
    const m = new Map<string, typeof INSTITUTIONS>();
    for (const i of INSTITUTIONS) m.set(i.country, [...(m.get(i.country) ?? []), i]);
    return [...m.entries()];
  }, []);

  function choose(id: string) {
    setInstId(id);
    const i = INSTITUTIONS.find((x) => x.id === id);
    setSiteUrl(i ? resolveBaseUrl(i) : "https://");
    setMethod(i?.auth.includes("password") ? "password" : "token");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    await connect(method === "token" ? { token } : { username, password });
  }

  async function viaExtension() {
    setBusy(true);
    setMsg({ tone: "info", text: t("connect.autoWaiting") });
    try {
      const res = await requestTokenViaExtension(siteUrl.trim().replace(/\/+$/, ""));
      setToken(res.token);
      if (!res.verified) setMsg({ tone: "info", text: t("connect.extUnverified") });
      await connect({ token: res.token });
    } catch (e) {
      setBusy(false);
      const code = e instanceof ExtensionTokenError ? e.code : errMsg(e);
      setMsg({ tone: "error", text: code === "CANCELLED" ? t("connect.extCancelled") : t("connect.extError", { code }) });
    }
  }

  async function connect(cred: { token: string } | { username: string; password: string }) {
    setBusy(true); setMsg(null);
    try {
      const url = siteUrl.trim().replace(/\/+$/, "");
      const id = inst?.id ?? `custom-${new URL(url).hostname}`;
      const acc = await connectAccount(id, url, cred);
      setPassword("");
      setMsg({ tone: "success", text: t("connect.success", { name: acc.fullname }) });
      const n = await syncAccount(acc);
      confetti({ y: 0.3 });
      toast(t("connect.found", { count: n }), 3200);
      go("");
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof MoodleError && e.code === "cors" ? t("connect.cors") : errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mx-auto max-w-xl">
      <form onSubmit={submit} className="space-y-4">
        <h1 className="text-xl font-bold">{t("connect.title")}</h1>
        <Field label={t("connect.institution")}>
          <Select value={instId} onChange={(e) => choose(e.target.value)}>
            {byCountry.map(([country, list]) => (
              <optgroup key={country} label={country === "XX" ? "Demo" : new Intl.DisplayNames([lang], { type: "region" }).of(country) ?? country}>
                {list.map((i) => <option key={i.id} value={i.id}>{i.name[lang]}</option>)}
              </optgroup>
            ))}
            <option value="custom">{t("connect.custom")}</option>
          </Select>
        </Field>
        <Field label={t("connect.siteUrl")} hint={inst && !inst.verified ? `⚠ ${t("common.unverified")}` : inst?.notes ? t(`inst.${inst.notes}`, { defaultValue: inst.notes }) : undefined}>
          <Input dir="ltr" type="url" required value={siteUrl} onChange={(e) => setSiteUrl(e.target.value)} />
        </Field>
        {hasExt && (
          <div className="space-y-1 rounded-xl border border-brand-100 bg-brand-50 p-4">
            <Button type="button" className="w-full" onClick={viaExtension} disabled={busy}>🎓 {t("connect.viaUniversity")}</Button>
            <p className="text-xs text-slate-600">{t("connect.autoHint")}</p>
          </div>
        )}
        <div>
          <span className="text-sm font-medium text-slate-700">{hasExt ? t("connect.otherMethods") : t("connect.method")}</span>
          <Tabs value={method} onChange={setMethod} items={[{ id: "password", label: t("connect.password") }, { id: "token", label: t("connect.token") }]} />
        </div>
        {method === "password" ? (
          <>
            <Field label={t("connect.username")}><Input dir="ltr" autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)} /></Field>
            <Field label={t("connect.passwordField")} hint={t("connect.passwordNote")}><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          </>
        ) : (
          <>
            {hasExt ? null : (
              <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                <p>{t("connect.installExt")}</p>
                <p className="text-xs text-slate-500">{t("connect.installSteps")}</p>
                <a href="./havruta-extension.zip" download className="text-sm font-medium text-brand-700 hover:underline">⬇ {t("connect.download")}</a>
              </div>
            )}
            <Field label={t("connect.tokenField")}><Input dir="ltr" required value={token} onChange={(e) => setToken(e.target.value)} /></Field>
          </>
        )}
        <Alert tone="info"><b>{t("connect.ssoTitle")}</b> {t("connect.ssoBody")}</Alert>
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>{busy ? t("common.loading") : t("connect.submit")}</Button>
          <Button type="button" variant="ghost" onClick={() => go("")}>{t("common.cancel")}</Button>
        </div>
      </form>
    </Card>
  );
}
