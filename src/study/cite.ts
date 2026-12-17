/** Citation panel helpers: rebuild a page from its overlapping chunks and find the cited part in it. */

export interface PageChunk { id: string; index: number; text: string }

/** Joins chunks in order, dropping the overlap between neighbours. Returns the text and each chunk's span in it. */
export function mergeChunks(chunks: PageChunk[]): { text: string; spans: Map<string, [number, number]> } {
  const sorted = [...chunks].sort((a, b) => a.index - b.index);
  let text = "";
  const spans = new Map<string, [number, number]>();
  for (const c of sorted) {
    let k = Math.min(400, c.text.length, text.length);
    while (k > 0 && !text.endsWith(c.text.slice(0, k))) k--;
    const start = text.length - k;
    if (k === 0 && text && !/\s$/.test(text)) text += "\n";
    const at = k === 0 ? text.length : start;
    text += c.text.slice(k);
    spans.set(c.id, [at, at + c.text.length]);
  }
  return { text, spans };
}

/** Reads "lecture.pdf, p. 3", "[lecture.pdf, עמ׳ 3]" or "lecture.pdf עמוד 3". */
export function parseSourceRef(ref: string | undefined): { title: string; page: number } | null {
  if (!ref) return null;
  const m = ref.trim().replace(/^\[|\]$/g, "").match(/^(.+?)[,،]?\s*(?:p\.|pp\.|page|עמ['׳]?|עמוד)\s*(\d{1,4})\b/i);
  return m ? { title: m[1].trim(), page: Number(m[2]) } : null;
}

/** A quote block for a note: each line prefixed with "> ", then the source. */
export function quoteFor(text: string, title: string, pageLabel: string): string {
  const body = text.trim().split("\n").map((l) => `> ${l}`).join("\n");
  return `${body}\n> — *${title}, ${pageLabel}*\n`;
}
