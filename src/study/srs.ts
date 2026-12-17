/** Flashcards with spaced repetition (SM-2), and export to Anki. */

export interface Card {
  id: string; courseId: string; front: string; back: string; source?: string; difficulty?: "easy" | "medium" | "hard";
  ease: number; interval: number; reps: number; due: number; createdAt: number; updatedAt: number;
}
export type Grade = "again" | "hard" | "good" | "easy";
const DAY = 86_400_000;
const Q: Record<Grade, number> = { again: 1, hard: 3, good: 4, easy: 5 };

export function newCard(p: Pick<Card, "courseId" | "front" | "back" | "source" | "difficulty">, now = Date.now()): Card {
  return { ...p, id: crypto.randomUUID(), ease: 2.5, interval: 0, reps: 0, due: now, createdAt: now, updatedAt: now };
}

/** SM-2: a lapse ("again") resets the card to tomorrow; otherwise the interval grows by the ease factor. */
export function review(c: Card, g: Grade, now = Date.now()): Card {
  const q = Q[g];
  const ease = Math.max(1.3, c.ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  let reps = c.reps, interval: number;
  if (q < 3) { reps = 0; interval = 1; }
  else {
    reps += 1;
    interval = reps === 1 ? 1 : reps === 2 ? 6 : Math.round(c.interval * ease);
    if (g === "hard") interval = Math.max(1, Math.round(interval * 0.8));
    if (g === "easy") interval = Math.round(interval * 1.3);
  }
  return { ...c, ease, reps, interval, due: now + interval * DAY, updatedAt: now };
}

/** Tab-separated, one card per line, for Anki's "Import File". Tabs and newlines inside a field become spaces / <br>. */
export function ankiTsv(cards: Pick<Card, "front" | "back" | "source">[]): string {
  const f = (s = "") => s.replace(/\t/g, " ").replace(/\r?\n/g, "<br>");
  return ["#separator:tab", "#html:true", "#columns:Front\tBack\tSource", ...cards.map((c) => `${f(c.front)}\t${f(c.back)}\t${f(c.source)}`)].join("\n") + "\n";
}

/** Pull the first JSON array out of a model's answer (it may be wrapped in a ```json block or text). */
export function parseJsonArray(text: string): unknown[] | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const src = fenced ? fenced[1] : text;
  const a = src.indexOf("["), z = src.lastIndexOf("]");
  if (a < 0 || z <= a) return null;
  try { const v = JSON.parse(src.slice(a, z + 1)); return Array.isArray(v) ? v : null; } catch { return null; }
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function validCards(raw: unknown[] | null): { front: string; back: string; source?: string; difficulty?: Card["difficulty"] }[] {
  return (raw ?? []).flatMap((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const front = str(o.front, 500), back = str(o.back, 1500);
    if (!front || !back) return [];
    const d = o.difficulty;
    return [{ front, back, source: str(o.sourceRef ?? o.source, 120) || undefined, difficulty: d === "easy" || d === "medium" || d === "hard" ? d : undefined }];
  });
}

export interface QuizQ { q: string; options?: string[]; answer: number | string; explain: string; source?: string }

export function validQuiz(raw: unknown[] | null): QuizQ[] {
  return (raw ?? []).flatMap((x): QuizQ[] => {
    const o = (x ?? {}) as Record<string, unknown>;
    const q = str(o.q ?? o.question, 600), explain = str(o.explain ?? o.explanation, 1500);
    if (!q) return [];
    const options = Array.isArray(o.options) ? o.options.map((v) => str(v, 300)).filter(Boolean).slice(0, 6) : undefined;
    if (options && options.length >= 2) {
      const a = Number(o.answer);
      if (!Number.isInteger(a) || a < 0 || a >= options.length) return [];
      return [{ q, options, answer: a, explain, source: str(o.sourceRef ?? o.source, 120) || undefined }];
    }
    const ans = str(o.answer, 1500);
    return ans ? [{ q, answer: ans, explain, source: str(o.sourceRef ?? o.source, 120) || undefined }] : [];
  });
}
