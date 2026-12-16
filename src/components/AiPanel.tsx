import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LlmError, prompts, streamCompletion, type Usage } from "../llm/client";
import { saveToCloud } from "../cloud";
import { createPost } from "../social/nostr";
import { getKV } from "../db/db";
import { Alert, Button, errMsg } from "./ui";

/** Streams an AI answer for a prompt; optional share-to-feed and save-to-OneDrive. */
export function AiPanel({ buildPrompt, label, title, courseHash, disabledReason }: { buildPrompt: () => Promise<string>; label: string; title: string; courseHash?: string; disabledReason?: string }) {
  const { t, i18n } = useTranslation();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const abort = useRef<AbortController | null>(null);

  async function run() {
    setText(""); setErr(""); setInfo(""); setUsage(null); setBusy(true);
    abort.current = new AbortController();
    try {
      const u = await streamCompletion({ system: prompts.system(i18n.language), prompt: await buildPrompt(), onText: (d) => setText((s) => s + d), signal: abort.current.signal });
      setUsage(u);
    } catch (e) {
      if (e instanceof LlmError) setErr(e.code === "NO_KEY" ? t("ai.noKey") : e.code === "BUDGET" ? t("ai.budget") : e.code === "REFUSAL" ? t("ai.refusal") : e.message);
      else if ((e as Error)?.name !== "AbortError") setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Button onClick={run} disabled={busy || !!disabledReason}>{label}</Button>
        {busy && <Button variant="subtle" onClick={() => abort.current?.abort()}>{t("ai.stop")}</Button>}
      </div>
      {disabledReason && <Alert tone="warn">{disabledReason}</Alert>}
      {err && <Alert tone="error">{err}</Alert>}
      {text && <div className="prose-pre rounded-xl border border-slate-200 bg-white p-4 text-sm leading-relaxed">{text}</div>}
      {usage && <p className="text-xs text-slate-500">{t("ai.cost", { cost: usage.costUsd.toFixed(4), input: usage.input, output: usage.output })}</p>}
      {text && !busy && (
        <div className="flex flex-wrap gap-2">
          {courseHash && <Button variant="subtle" onClick={async () => {
            await createPost({ courseHash, kind: "summary", title, body: text, tags: [], authorName: await getKV<string>("settings.displayName", "") || undefined });
            setInfo(t("common.done"));
          }}>{t("ai.share")}</Button>}
          <Button variant="subtle" onClick={async () => {
            try { const where = await saveToCloud(title, text); setInfo(t("cloud.savedTo", { name: where })); }
            catch (e) { setErr(errMsg(e) === "NO_CLOUD" ? t("cloud.noCloud") : errMsg(e)); }
          }}>{t("cloud.save")}</Button>
        </div>
      )}
      {info && <Alert tone="success">{info}</Alert>}
    </div>
  );
}
