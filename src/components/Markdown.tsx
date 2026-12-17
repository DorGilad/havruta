import { Fragment, type ReactNode } from "react";

/**
 * A small, safe Markdown renderer for AI answers: headings, lists, bold/italic, inline code,
 * code blocks, quotes and simple tables. It builds React elements, never HTML strings.
 */
function inline(text: string, key = ""): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(__[^_]+__)|(\*[^*\s][^*]*\*)|(\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0], k = `${key}-${i++}`;
    if (m[1]) out.push(<code key={k} className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.85em]" dir="ltr">{tok.slice(1, -1)}</code>);
    else if (m[2] || m[3]) out.push(<strong key={k}>{inline(tok.slice(2, -2), k)}</strong>);
    else if (m[4]) out.push(<em key={k}>{inline(tok.slice(1, -1), k)}</em>);
    else {
      const [, label, href] = tok.match(/^\[([^\]]+)\]\((.+)\)$/)!;
      out.push(<a key={k} href={href} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">{label}</a>);
    }
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const k = `b${i}`;
    if (/^```/.test(line)) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) body.push(lines[i++]);
      i++;
      blocks.push(<pre key={k} dir="ltr" className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-start text-xs leading-relaxed text-slate-100"><code>{body.join("\n")}</code></pre>);
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const cls = h[1].length <= 2 ? "mt-3 text-base font-bold" : "mt-2 font-semibold";
      blocks.push(<p key={k} className={cls}>{inline(h[2], k)}</p>);
      i++;
      continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]/.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, ""));
      const L = ordered ? "ol" : "ul";
      blocks.push(<L key={k} className={`${ordered ? "list-decimal" : "list-disc"} space-y-0.5 ps-5`}>{items.map((x, j) => <li key={j}>{inline(x, `${k}-${j}`)}</li>)}</L>);
      continue;
    }
    if (/^\|.*\|\s*$/.test(line)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) {
        if (!/^\|[\s:-]+(\|[\s:-]+)*\|\s*$/.test(lines[i])) rows.push(lines[i].trim().slice(1, -1).split("|").map((c) => c.trim()));
        i++;
      }
      blocks.push(
        <div key={k} className="overflow-x-auto"><table className="min-w-full border-collapse text-xs">
          <tbody>{rows.map((r, ri) => <tr key={ri} className={ri === 0 ? "bg-slate-50 font-semibold" : ""}>{r.map((c, ci) => <td key={ci} className="border border-slate-200 px-2 py-1">{inline(c, `${k}-${ri}-${ci}`)}</td>)}</tr>)}</tbody>
        </table></div>,
      );
      continue;
    }
    if (/^>\s?/.test(line)) {
      const q: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ""));
      blocks.push(<blockquote key={k} className="border-s-4 border-slate-200 ps-3 text-slate-600">{q.map((x, j) => <Fragment key={j}>{inline(x, `${k}-${j}`)}<br /></Fragment>)}</blockquote>);
      continue;
    }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) { blocks.push(<hr key={k} className="border-slate-200" />); i++; continue; }
    if (!line.trim()) { i++; continue; }
    const para: string[] = [lines[i++]]; // always take at least one line, so odd lines never stall the loop
    while (i < lines.length && lines[i].trim() && !/^(```|#{1,4}\s|\s*([-*•]|\d+[.)])\s+|>|\|)/.test(lines[i])) para.push(lines[i++]);
    blocks.push(<p key={k}>{para.map((x, j) => <Fragment key={j}>{j > 0 && <br />}{inline(x, `${k}-${j}`)}</Fragment>)}</p>);
  }
  return <div className="space-y-2 break-words text-sm leading-relaxed" dir="auto">{blocks}</div>;
}
