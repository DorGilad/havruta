/**
 * Unified BYOK LLM client. Keys come from the encrypted vault and calls go
 * straight from the browser to the provider. Nothing passes through a Havruta server.
 */
import { vault } from "../crypto/vault";
import { getKV, setKV } from "../db/db";

export type Provider = "anthropic" | "openai" | "gemini";

export interface ModelOption { id: string; label: string; inPerM: number; outPerM: number }

/** Prices are USD per 1M tokens, used only for the local cost estimate. */
export const MODELS: Record<Provider, ModelOption[]> = {
  anthropic: [
    { id: "claude-opus-5-5", label: "Claude Opus 5.5", inPerM: 4, outPerM: 20 },
    { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", inPerM: 2, outPerM: 10 },
    { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", inPerM: 0.1, outPerM: 0.5 },
  ],
  // Model ids for other providers are user-editable in Settings; these are placeholders.
  openai: [{ id: "gpt-5", label: "OpenAI (custom model id)", inPerM: 0, outPerM: 0 }],
  gemini: [{ id: "gemini-2.5-pro", label: "Gemini (custom model id)", inPerM: 0, outPerM: 0 }],
};

export const keyName = (p: Provider) => `llm:${p}`;

export interface LlmSettings { provider: Provider; model: string; monthlyBudgetUsd: number }
export const DEFAULT_LLM: LlmSettings = { provider: "anthropic", model: "claude-opus-5-5", monthlyBudgetUsd: 5 };

export async function getLlmSettings() { return getKV<LlmSettings>("settings.llm", DEFAULT_LLM); }

export interface StreamOptions {
  system: string;
  prompt: string;
  onText: (delta: string) => void;
  signal?: AbortSignal;
}

export interface Usage { input: number; output: number; costUsd: number }

function monthKey() { const d = new Date(); return `usage.${d.getFullYear()}-${d.getMonth() + 1}`; }
export async function monthSpend() { return getKV<number>(monthKey(), 0); }
async function addSpend(usd: number) { await setKV(monthKey(), (await monthSpend()) + usd); }

function estimate(model: string, provider: Provider, input: number, output: number): number {
  const m = MODELS[provider].find((x) => x.id === model);
  return m ? (input * m.inPerM + output * m.outPerM) / 1_000_000 : 0;
}

export class LlmError extends Error {
  constructor(message: string, public code: "NO_KEY" | "BUDGET" | "REFUSAL" | "API") { super(message); }
}

export async function streamCompletion(o: StreamOptions): Promise<Usage> {
  const s = await getLlmSettings();
  const key = await vault.get(keyName(s.provider));
  if (!key) throw new LlmError("No API key", "NO_KEY");
  if (s.monthlyBudgetUsd > 0 && (await monthSpend()) >= s.monthlyBudgetUsd) throw new LlmError("Monthly budget reached", "BUDGET");

  let usage: Usage;
  if (s.provider === "anthropic") usage = await streamAnthropic(key, s.model, o);
  else if (s.provider === "openai") usage = await streamOpenAI(key, s.model, o);
  else usage = await streamGemini(key, s.model, o);
  await addSpend(usage.costUsd);
  return usage;
}

async function streamAnthropic(apiKey: string, model: string, o: StreamOptions): Promise<Usage> {
  // dangerouslyAllowBrowser sends `anthropic-dangerous-direct-browser-access: true`.
  // Acceptable here: it is the user's own key, stored encrypted on the user's own device.
  const { default: Anthropic } = await import("@anthropic-ai/sdk"); // loaded only when Claude is used
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  const params = {
    model,
    max_tokens: 64000,
    thinking: { type: "adaptive" as const },
    output_config: { effort: "medium" as const },
    system: o.system,
    messages: [{ role: "user" as const, content: o.prompt }],
  };
  // Server-side fallback on refusal (Opus 5.5 / Sonnet 5.5); Haiku has no server-side fallback.
  const useFallback = model !== "claude-haiku-5-5";
  const stream = useFallback
    ? client.beta.messages.stream({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }, { signal: o.signal })
    : client.messages.stream(params, { signal: o.signal });

  try {
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") o.onText(event.delta.text);
    }
    const msg = await stream.finalMessage();
    if (msg.stop_reason === "refusal") throw new LlmError("The model declined this request", "REFUSAL");
    const input = msg.usage.input_tokens + (msg.usage.cache_read_input_tokens ?? 0) + (msg.usage.cache_creation_input_tokens ?? 0);
    const output = msg.usage.output_tokens;
    return { input, output, costUsd: estimate(model, "anthropic", input, output) };
  } catch (e) {
    if (e instanceof LlmError) throw e;
    if (e instanceof Anthropic.AuthenticationError) throw new LlmError("Invalid Anthropic API key", "API");
    if (e instanceof Anthropic.RateLimitError) throw new LlmError("Rate limited — try again shortly", "API");
    if (e instanceof Anthropic.APIError) throw new LlmError(e.message, "API");
    throw e;
  }
}

async function* sseLines(res: Response): AsyncGenerator<string> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line.startsWith("data:")) yield line.slice(5).trim();
    }
  }
}

async function streamOpenAI(apiKey: string, model: string, o: StreamOptions): Promise<Usage> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    signal: o.signal,
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, stream: true, stream_options: { include_usage: true }, messages: [{ role: "system", content: o.system }, { role: "user", content: o.prompt }] }),
  });
  if (!res.ok) throw new LlmError(`OpenAI HTTP ${res.status}`, "API");
  let input = 0, output = 0;
  for await (const data of sseLines(res)) {
    if (data === "[DONE]") break;
    const j = JSON.parse(data);
    const t = j.choices?.[0]?.delta?.content;
    if (t) o.onText(t);
    if (j.usage) { input = j.usage.prompt_tokens; output = j.usage.completion_tokens; }
  }
  return { input, output, costUsd: estimate(model, "openai", input, output) };
}

async function streamGemini(apiKey: string, model: string, o: StreamOptions): Promise<Usage> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
  const res = await fetch(url, {
    method: "POST",
    signal: o.signal,
    headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: o.system }] }, contents: [{ role: "user", parts: [{ text: o.prompt }] }] }),
  });
  if (!res.ok) throw new LlmError(`Gemini HTTP ${res.status}`, "API");
  let input = 0, output = 0;
  for await (const data of sseLines(res)) {
    const j = JSON.parse(data);
    for (const p of j.candidates?.[0]?.content?.parts ?? []) if (p.text) o.onText(p.text);
    if (j.usageMetadata) { input = j.usageMetadata.promptTokenCount ?? 0; output = j.usageMetadata.candidatesTokenCount ?? 0; }
  }
  return { input, output, costUsd: estimate(model, "gemini", input, output) };
}

/** Prompt builders for course study tasks. Output language follows the UI language. */
export const prompts = {
  system(lang: string) {
    return `You are a study assistant inside Havruta, a student learning app. Answer in ${lang === "he" ? "Hebrew" : "English"} unless the student writes in another language. Be accurate, cite which course section a point comes from, and say plainly when the material provided is not enough to answer. Help the student learn; do not write graded work for them to submit as their own.`;
  },
  summarize(courseName: string, material: string) {
    return `Course: ${courseName}\n\nCourse material (sections, activity names and descriptions from Moodle):\n<material>\n${material}\n</material>\n\nWrite a structured study summary: key topics per section, core concepts with one-line explanations, and 5 self-check questions at the end.`;
  },
  recitation(courseName: string, material: string) {
    return `I am on the teaching staff (TA / lecturer) of: ${courseName}\n\nCourse material (sections, activity names and descriptions from Moodle):\n<material>\n${material}\n</material>\n\nHelp me prepare a recitation (tutorial session) for the current topics: learning goals, a 45–90 minute session outline, 4–6 worked examples that build in difficulty with full solutions, common student mistakes to address, and 3 short exit questions.`;
  },
  faq(courseName: string, questions: string) {
    return `I am on the teaching staff of: ${courseName}\n\nThese are recent student questions from the course feed:\n<questions>\n${questions}\n</questions>\n\nGroup them into themes, write a concise FAQ answer for each theme, and point out which topics students seem to struggle with most so I can address them in class.`;
  },
  assignmentHelp(assignmentName: string, intro: string) {
    return `Assignment: ${assignmentName}\n\nInstructions from Moodle:\n<instructions>\n${intro}\n</instructions>\n\nHelp me plan this assignment: restate what is being asked, list the concepts I need, propose a step-by-step work plan and a checklist to verify before submitting. Do not write the final answer for me.`;
  },
};
