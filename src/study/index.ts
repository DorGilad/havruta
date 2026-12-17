/** Course study tools: read files into a local index, ask with citations, make flashcards and quizzes. */
import { db, type StudyDoc } from "../db/db";
import { extract } from "./extract";
import { chunkPages, fixVisualHebrew, search, type Chunk, type Hit, type Page } from "./search";

export async function addDocument(courseId: string, blob: Blob, title: string, source: StudyDoc["source"]): Promise<StudyDoc> {
  const ex = await extract(blob, title);
  const id = `${courseId}:${source}:${title}`;
  const doc: StudyDoc = {
    id, courseId, title, kind: ex.kind, pages: ex.pages.length, emptyPages: ex.emptyPages,
    chars: ex.pages.reduce((n, p) => n + p.text.length, 0), visualHebrew: ex.visualHebrew, fixedHebrew: ex.visualHebrew, source, addedAt: Date.now(),
  };
  const pages = ex.visualHebrew ? ex.pages.map((p) => ({ ...p, text: fixVisualHebrew(p.text) })) : ex.pages;
  await saveDoc(doc, pages);
  return doc;
}

async function saveDoc(doc: StudyDoc, pages: Page[]) {
  const chunks = chunkPages(pages, { docId: doc.id, courseId: doc.courseId, docTitle: doc.title });
  await db.transaction("rw", [db.studyDocs, db.studyChunks], async () => {
    await db.studyChunks.where("docId").equals(doc.id).delete();
    await db.studyDocs.put(doc);
    await db.studyChunks.bulkPut(chunks);
  });
}

/** Undo or redo the visual-Hebrew fix: the stored text is reversed line by line (the fix is its own inverse). */
export async function toggleHebrewFix(docId: string) {
  const doc = await db.studyDocs.get(docId);
  if (!doc) return;
  const chunks = await db.studyChunks.where("docId").equals(docId).sortBy("index");
  // Rebuild pages from chunks without the overlap: join each page's chunks by their first appearance.
  const byPage = new Map<number, string>();
  for (const c of chunks) byPage.set(c.page, byPage.has(c.page) ? mergeOverlap(byPage.get(c.page)!, c.text) : c.text);
  const pages = [...byPage].map(([n, text]) => ({ n, text: fixVisualHebrew(text) }));
  await saveDoc({ ...doc, fixedHebrew: !doc.fixedHebrew }, pages);
}

function mergeOverlap(a: string, b: string): string {
  for (let k = Math.min(a.length, b.length, 200); k > 10; k--) if (a.endsWith(b.slice(0, k))) return a + b.slice(k);
  return `${a} ${b}`;
}

export async function removeDocument(docId: string) {
  await db.transaction("rw", [db.studyDocs, db.studyChunks], async () => {
    await db.studyChunks.where("docId").equals(docId).delete();
    await db.studyDocs.delete(docId);
  });
}

export async function findInCourse(courseId: string, query: string, k = 6, docIds?: string[]): Promise<Hit[]> {
  let chunks = await db.studyChunks.where("courseId").equals(courseId).toArray();
  if (docIds?.length) chunks = chunks.filter((c) => docIds.includes(c.docId));
  return search(chunks, query, k);
}

/** Up to `max` characters of a document set, in page order: for flashcards and quizzes. */
export async function materialFor(courseId: string, docIds: string[], max = 60_000): Promise<{ text: string; truncated: boolean }> {
  const chunks = (await db.studyChunks.where("courseId").equals(courseId).toArray())
    .filter((c) => !docIds.length || docIds.includes(c.docId))
    .sort((a, b) => a.docId.localeCompare(b.docId) || a.index - b.index);
  let text = "", lastKey = "";
  for (const c of chunks) {
    const key = `${c.docTitle}|${c.page}`;
    const piece = (key !== lastKey ? `\n\n[${c.docTitle}, p. ${c.page}]\n` : "\n") + c.text;
    if (text.length + piece.length > max) return { text, truncated: true };
    text += piece; lastKey = key;
  }
  return { text, truncated: false };
}

export function sourcesBlock(hits: Hit[]): string {
  return hits.map((h, i) => `<source id="${i + 1}" file="${h.chunk.docTitle}" page="${h.chunk.page}">\n${h.chunk.text}\n</source>`).join("\n\n");
}

export const studyPrompts = {
  ask(lang: string) {
    const L = lang === "he" ? "Hebrew" : "English";
    const none = lang === "he" ? "הנושא אינו מופיע בחומרים שנטענו." : "This topic does not appear in the loaded materials.";
    return `You answer a university student's question using ONLY the course sources given in <source> tags. Answer in ${L}. After every claim, cite its source as [n] using the source id (for example [2]). If the sources do not answer the question, reply exactly: "${none}" and, if useful, say briefly what the sources do cover. Do not use outside knowledge. Use Markdown; formulas in $...$.`;
  },
  cards(lang: string, n: number) {
    return `From the course material below, write ${n} flashcards for studying, in ${lang === "he" ? "Hebrew" : "English"} (keep technical terms and formulas as in the material). Each card tests one idea. Reply with a JSON array only: [{"front": "...", "back": "...", "sourceRef": "<file>, p. <page>", "difficulty": "easy|medium|hard"}]. Take sourceRef from the [file, p. N] markers. Formulas in $...$.`;
  },
  quiz(lang: string, n: number) {
    return `From the course material below, write a practice quiz of ${n} questions in ${lang === "he" ? "Hebrew" : "English"}: mostly multiple choice (4 options), and a few short open questions. Reply with a JSON array only: [{"q": "...", "options": ["...", "...", "...", "..."], "answer": <index of the correct option, from 0>, "explain": "why", "sourceRef": "<file>, p. <page>"}]; for an open question omit "options" and give "answer" as the model answer text. Take sourceRef from the [file, p. N] markers. Formulas in $...$.`;
  },
};

export type { Chunk, Hit };
