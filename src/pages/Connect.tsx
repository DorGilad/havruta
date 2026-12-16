import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { INSTITUTIONS, resolveBaseUrl } from "../moodle/institutions";
import { connectAccount, syncAccount } from "../moodle/sync";
import { MoodleError } from "../moodle/client";
import { Alert, Button, Card, Field, Input, Select, Tabs, errMsg } from "../components/ui";
import { go } from "../components/hooks";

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
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);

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
    setBusy(true); setMsg(null);
    try {
      const url = siteUrl.trim().replace(/\/+$/, "");
      const id = inst?.id ?? `custom-${new URL(url).hostname}`;
      const acc = await connectAccount(id, url, method === "token" ? { token } : { username, password });
      setPassword("");
      setMsg({ tone: "success", text: t("connect.success", { name: acc.fullname }) });
      await syncAccount(acc);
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
        <Field label={t("connect.siteUrl")} hint={inst && !inst.verified ? `⚠ ${t("common.unverified")}` : inst?.notes}>
          <Input dir="ltr" type="url" required value={siteUrl} onChange={(e) => setSiteUrl(e.target.value)} />
        </Field>
        <div>
          <span className="text-sm font-medium text-slate-700">{t("connect.method")}</span>
          <Tabs value={method} onChange={setMethod} items={[{ id: "password", label: t("connect.password") }, { id: "token", label: t("connect.token") }]} />
        </div>
        {method === "password" ? (
          <>
            <Field label={t("connect.username")}><Input dir="ltr" autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)} /></Field>
            <Field label={t("connect.passwordField")} hint={t("connect.passwordNote")}><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          </>
        ) : (
          <Field label={t("connect.tokenField")}><Input dir="ltr" required value={token} onChange={(e) => setToken(e.target.value)} /></Field>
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
