/**
 * Shared whiteboard state for study rooms. Pure functions, so every device reaches the same board
 * whatever order the messages arrive in: strokes are kept by id, a clear removes everything drawn
 * before it, and an undo removes one stroke by id.
 * Points are integers on a fixed 1600×1000 canvas, flattened as [x0, y0, x1, y1, …].
 */
export const BOARD_W = 1600;
export const BOARD_H = 1000;
export const COLORS = ["#0f172a", "#dc2626", "#2563eb", "#16a34a", "#f59e0b", "#ffffff"] as const; // last one is the eraser
export const MAX_POINTS = 1500;
export const MAX_STROKES = 3000;

export interface Stroke { id: string; ts: number; c: number; w: number; marker?: boolean; pts: number[] }
export interface Board { strokes: Stroke[]; clearedAt: number; removed: string[] }

export const emptyBoard = (): Board => ({ strokes: [], clearedAt: 0, removed: [] });

/** Accept a stroke from the network only in the expected shape and size. */
export function cleanStroke(x: unknown): Stroke | null {
  const s = x as Stroke;
  if (!s || typeof s.id !== "string" || s.id.length > 64 || typeof s.ts !== "number" || !Number.isFinite(s.ts)) return null;
  if (!Array.isArray(s.pts) || s.pts.length < 2 || s.pts.length % 2 || s.pts.length > MAX_POINTS * 2) return null;
  const pts: number[] = [];
  for (let i = 0; i < s.pts.length; i += 2) {
    const px = Number(s.pts[i]), py = Number(s.pts[i + 1]);
    if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
    pts.push(Math.min(BOARD_W, Math.max(0, Math.round(px))), Math.min(BOARD_H, Math.max(0, Math.round(py))));
  }
  const c = Number.isInteger(s.c) && s.c >= 0 && s.c < COLORS.length ? s.c : 0;
  const w = Math.min(40, Math.max(1, Math.round(Number(s.w) || 3)));
  return { id: s.id, ts: s.ts, c, w, marker: !!s.marker, pts };
}

export function addStroke(b: Board, s: Stroke): Board {
  if (s.ts < b.clearedAt || b.removed.includes(s.id) || b.strokes.some((x) => x.id === s.id)) return b;
  const strokes = [...b.strokes, s].sort((x, y) => x.ts - y.ts || (x.id < y.id ? -1 : 1)).slice(-MAX_STROKES);
  return { ...b, strokes };
}

export function removeStroke(b: Board, id: string): Board {
  return { ...b, strokes: b.strokes.filter((s) => s.id !== id), removed: [...b.removed, id].slice(-500) };
}

export function clearBoard(b: Board, ts: number): Board {
  if (ts <= b.clearedAt) return b;
  return { ...b, clearedAt: ts, strokes: b.strokes.filter((s) => s.ts >= ts) };
}

/** Merge a snapshot from a peer who was in the room before me. */
export function mergeBoard(b: Board, snap: { strokes?: unknown[]; clearedAt?: unknown; removed?: unknown[] }): Board {
  let out = typeof snap.clearedAt === "number" ? clearBoard(b, snap.clearedAt) : b;
  for (const id of (snap.removed ?? []).filter((x): x is string => typeof x === "string").slice(-500)) out = removeStroke(out, id);
  for (const raw of (snap.strokes ?? []).slice(-MAX_STROKES)) { const s = cleanStroke(raw); if (s) out = addStroke(out, s); }
  return out;
}

/** Drop points closer than `min` to the previous kept one, so a stroke stays small on the wire. */
export function thin(pts: number[], min = 2): number[] {
  if (pts.length <= 4) return pts;
  const out = [pts[0], pts[1]];
  for (let i = 2; i < pts.length - 2; i += 2) {
    if (Math.hypot(pts[i] - out[out.length - 2], pts[i + 1] - out[out.length - 1]) >= min) out.push(pts[i], pts[i + 1]);
  }
  out.push(pts[pts.length - 2], pts[pts.length - 1]);
  return out.slice(0, MAX_POINTS * 2);
}
