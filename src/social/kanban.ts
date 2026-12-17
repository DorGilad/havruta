/**
 * Group exam board: cards in four columns, shared inside an encrypted study group.
 * Every field carries its own timestamp and author, so two people editing different fields of the
 * same card both keep their change, and the same field ends on the same value on every device
 * (newer timestamp wins, then the larger author id). Deleting a card is a timestamped field too,
 * so an older edit arriving later cannot bring it back.
 */
export const COLUMNS = ["todo", "writing", "review", "done"] as const;
export type Column = (typeof COLUMNS)[number];

export interface Field<T> { v: T; ts: number; by: string }
export interface KCard {
  id: string;
  title: Field<string>;
  col: Field<Column>;
  assignee: Field<string>;
  due: Field<number | null>; // unix seconds
  link: Field<string>;
  order: Field<number>;
  deleted: Field<boolean>;
}
export type KBoard = Record<string, KCard>;
export type EditableField = "title" | "col" | "assignee" | "due" | "link" | "order" | "deleted";

const FIELDS: EditableField[] = ["title", "col", "assignee", "due", "link", "order", "deleted"];
export const MAX_CARDS = 300;

const newer = (a: Field<unknown>, b: Field<unknown>) => a.ts !== b.ts ? a.ts > b.ts : a.by > b.by;

export function newCard(id: string, title: string, by: string, ts: number, col: Column = "todo", order = ts): KCard {
  const f = <T>(v: T): Field<T> => ({ v, ts, by });
  return { id, title: f(title.trim().slice(0, 200)), col: f(col), assignee: f(""), due: f(null), link: f(""), order: f(order), deleted: f(false) };
}

/** Set one field; the timestamp is at least one past the field's current one, so a slow clock still moves it forward. */
export function setField<K extends EditableField>(c: KCard, key: K, v: KCard[K]["v"], by: string, now: number): KCard {
  const ts = Math.max(now, c[key].ts + 1);
  return { ...c, [key]: { v, ts, by } };
}

export function mergeCard(a: KCard, b: KCard): KCard {
  const out = { ...a };
  for (const k of FIELDS) if (newer(b[k], a[k])) (out as Record<string, unknown>)[k] = b[k];
  return out;
}

export function mergeBoard(board: KBoard, incoming: KCard[]): KBoard {
  const out: KBoard = { ...board };
  for (const c of incoming) out[c.id] = out[c.id] ? mergeCard(out[c.id], c) : c;
  // Keep the board bounded: drop the oldest deleted cards first.
  const ids = Object.keys(out);
  if (ids.length > MAX_CARDS) {
    ids.sort((x, y) => Number(out[y].deleted.v) - Number(out[x].deleted.v) || out[x].deleted.ts - out[y].deleted.ts);
    for (const id of ids.slice(0, ids.length - MAX_CARDS)) delete out[id];
  }
  return out;
}

export function columnCards(board: KBoard, col: Column): KCard[] {
  return Object.values(board).filter((c) => !c.deleted.v && c.col.v === col).sort((a, b) => a.order.v - b.order.v || (a.id < b.id ? -1 : 1));
}

/** Accept a card from the network only in the expected shape. */
export function cleanCard(x: unknown): KCard | null {
  const c = x as Record<string, Field<unknown>> & { id?: unknown };
  if (!c || typeof c.id !== "string" || !/^[\w-]{4,64}$/.test(c.id)) return null;
  const field = <T>(f: Field<unknown> | undefined, check: (v: unknown) => T | undefined): Field<T> | null => {
    if (!f || typeof f.ts !== "number" || !Number.isFinite(f.ts) || typeof f.by !== "string" || f.by.length > 64) return null;
    const v = check(f.v);
    return v === undefined ? null : { v, ts: f.ts, by: f.by };
  };
  const str = (max: number) => (v: unknown) => (typeof v === "string" ? v.slice(0, max) : undefined);
  const link = (v: unknown) => (typeof v !== "string" ? undefined : v === "" || /^https:\/\/[^\s]+$/i.test(v) || /^#\/[\w/?=&.-]*$/.test(v) ? v.slice(0, 500) : "");
  const out = {
    id: c.id,
    title: field(c.title, str(200)),
    col: field(c.col, (v) => (COLUMNS as readonly unknown[]).includes(v) ? (v as Column) : undefined),
    assignee: field(c.assignee, str(60)),
    due: field(c.due, (v) => (v === null ? null : typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : undefined)),
    link: field(c.link, link),
    order: field(c.order, (v) => (typeof v === "number" && Number.isFinite(v) ? v : undefined)),
    deleted: field(c.deleted, (v) => (typeof v === "boolean" ? v : undefined)),
  };
  return Object.values(out).some((v) => v === null) ? null : (out as KCard);
}

/** Order value that puts a card between two neighbours (or at an end). */
export function orderBetween(before?: number, after?: number): number {
  if (before === undefined && after === undefined) return Date.now();
  if (before === undefined) return (after as number) - 1;
  if (after === undefined) return before + 1;
  return (before + after) / 2;
}
