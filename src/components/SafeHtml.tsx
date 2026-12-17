/**
 * Shows HTML from Moodle (announcements, forum posts) without ever handing it to the browser as HTML.
 * The markup is parsed into an inert document, then rebuilt as React elements from a short allowlist of
 * tags. No attributes are copied except a checked link address; scripts, styles, images, iframes, forms and
 * event handlers simply do not exist in the output. Text direction follows each paragraph (dir="auto").
 */
import { createElement, type ReactNode } from "react";
import { safeHref } from "../lib/safe";

const BLOCK: Record<string, string> = {
  p: "my-2", div: "my-1", blockquote: "my-2 border-s-4 border-slate-200 ps-3 text-slate-600", pre: "my-2 overflow-x-auto rounded-lg bg-slate-50 p-2 text-xs",
  ul: "my-2 list-disc ps-6", ol: "my-2 list-decimal ps-6", li: "my-0.5", h1: "mt-3 mb-1 font-bold", h2: "mt-3 mb-1 font-bold", h3: "mt-3 mb-1 font-semibold",
  h4: "mt-2 font-semibold", h5: "mt-2 font-semibold", h6: "mt-2 font-semibold", table: "my-2 block overflow-x-auto text-xs", tr: "", td: "border border-slate-200 px-2 py-1", th: "border border-slate-200 px-2 py-1 font-semibold",
  tbody: "", thead: "",
};
const INLINE: Record<string, string> = { b: "font-semibold", strong: "font-semibold", i: "italic", em: "italic", u: "underline", s: "line-through", code: "rounded bg-slate-100 px-1 text-[0.9em]", span: "", small: "text-xs", sub: "", sup: "" };
const DROP = new Set(["script", "style", "iframe", "object", "embed", "form", "input", "button", "select", "textarea", "svg", "math", "noscript", "template", "link", "meta", "head", "title"]);

function convert(node: Node, key: string, depth: number): ReactNode {
  if (depth > 40) return null;
  if (node.nodeType === 3) return node.textContent;
  if (node.nodeType !== 1) return null;
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (DROP.has(tag)) return null;
  const kids = Array.from(el.childNodes, (c, i) => convert(c, `${key}.${i}`, depth + 1));
  if (tag === "br") return createElement("br", { key });
  if (tag === "hr") return createElement("hr", { key, className: "my-3 border-slate-200" });
  if (tag === "img") { const alt = el.getAttribute("alt")?.trim(); return alt ? `[${alt}]` : null; }
  if (tag === "a") {
    const href = safeHref(el.getAttribute("href") ?? "", { allowHttp: true });
    return href ? createElement("a", { key, href, target: "_blank", rel: "noopener noreferrer nofollow", className: "break-words text-brand-700 underline underline-offset-2" }, kids)
      : createElement("span", { key }, kids);
  }
  if (tag in BLOCK) return createElement(tag, { key, className: BLOCK[tag] || undefined, dir: /^(p|div|li|blockquote|h\d)$/.test(tag) ? "auto" : undefined }, kids);
  if (tag in INLINE) return createElement(tag, { key, className: INLINE[tag] || undefined }, kids);
  return createElement("span", { key }, kids); // unknown tags keep their text only
}

export function SafeHtml({ html, className = "" }: { html: string; className?: string }) {
  const doc = new DOMParser().parseFromString(html || "", "text/html");
  return <div className={`break-words text-sm leading-relaxed text-slate-700 ${className}`}>{Array.from(doc.body.childNodes, (n, i) => convert(n, String(i), 0))}</div>;
}

/** Plain text preview (one or two lines in lists). */
export const htmlText = (html: string) => new DOMParser().parseFromString(html || "", "text/html").body.textContent?.replace(/\s+/g, " ").trim() ?? "";
