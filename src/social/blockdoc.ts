/**
 * Shared notes for study rooms, merged per line instead of "last whole text wins".
 * Each line is a block with a stable id, an order key, a Lamport clock and the peer that wrote it last.
 * Deleting keeps a tombstone, so a line removed on one device does not come back from another.
 * Merge is per block: the higher (clock, peer) wins. It is commutative, associative and idempotent,
 * so peers that see the same edits in any order end with the same text.
 */
export interface Block { id: string; text: string; pos: string; clock: number; peer: string; deleted?: boolean }
export interface BlockDoc { blocks: Record<string, Block>; clock: number }

export const emptyDoc = (): BlockDoc => ({ blocks: {}, clock: 0 });

const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";
/** An order key strictly between a and b ("" means open end). Keys never end in "0", so there is always room. */
export function between(a: string, b: string): string {
  let out = "";
  for (let i = 0; ; i++) {
    const da = i < a.length ? DIGITS.indexOf(a[i]) : 0;
    const db = i < b.length ? DIGITS.indexOf(b[i]) : DIGITS.length;
    if (db - da > 1) return out + DIGITS[Math.floor((da + db) / 2)];
    out += DIGITS[da];
    if (i >= a.length && db - da <= 1 && i >= b.length) return out + DIGITS[18];
  }
}

const wins = (x: Block, y: Block) => x.clock > y.clock || (x.clock === y.clock && x.peer > y.peer);

export function visible(doc: BlockDoc): Block[] {
  return Object.values(doc.blocks).filter((b) => !b.deleted).sort((x, y) => (x.pos < y.pos ? -1 : x.pos > y.pos ? 1 : x.id < y.id ? -1 : 1));
}
export const toText = (doc: BlockDoc) => visible(doc).map((b) => b.text).join("\n");

export function merge(a: BlockDoc, b: BlockDoc): BlockDoc {
  const blocks: Record<string, Block> = { ...a.blocks };
  for (const [id, blk] of Object.entries(b.blocks)) if (!blocks[id] || wins(blk, blocks[id])) blocks[id] = blk;
  return { blocks, clock: Math.max(a.clock, b.clock) };
}

/**
 * Applies a local edit: the new full text is compared with the current lines (LCS), unchanged lines keep
 * their blocks, a removed line becomes a tombstone, an added line a new block, and a line replaced in place
 * keeps its block with new text.
 */
export function edit(doc: BlockDoc, text: string, peer: string, newId: () => string = () => crypto.randomUUID()): BlockDoc {
  const cur = visible(doc), next = text.split("\n");
  const A = cur.map((b) => b.text);
  const L = Array.from({ length: A.length + 1 }, () => new Uint32Array(next.length + 1));
  for (let i = A.length - 1; i >= 0; i--) for (let j = next.length - 1; j >= 0; j--) L[i][j] = A[i] === next[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  type Op = { k: "same"; b: Block } | { k: "del"; b: Block } | { k: "add"; text: string };
  const ops: Op[] = [];
  let i = 0, j = 0;
  while (i < A.length || j < next.length) {
    if (i < A.length && j < next.length && A[i] === next[j]) { ops.push({ k: "same", b: cur[i] }); i++; j++; }
    else if (j < next.length && (i >= A.length || L[i][j + 1] >= L[i + 1][j])) ops.push({ k: "add", text: next[j++] });
    else ops.push({ k: "del", b: cur[i++] });
  }
  let clock = doc.clock;
  const blocks = { ...doc.blocks };
  const tick = () => ++clock;
  // Pair a deletion with the addition right next to it: that is an edited line, it keeps its id.
  const out: Op[] = [];
  for (let k = 0; k < ops.length; k++) {
    const o = ops[k], n = ops[k + 1];
    if (o.k === "del" && n?.k === "add") { blocks[o.b.id] = { ...o.b, text: n.text, clock: tick(), peer }; out.push({ k: "same", b: blocks[o.b.id] }); k++; continue; }
    if (o.k === "add" && n?.k === "del") { blocks[n.b.id] = { ...n.b, text: o.text, clock: tick(), peer }; out.push({ k: "same", b: blocks[n.b.id] }); k++; continue; }
    out.push(o);
  }
  for (let k = 0; k < out.length; k++) {
    const o = out[k];
    if (o.k === "del") { blocks[o.b.id] = { ...o.b, deleted: true, clock: tick(), peer }; continue; }
    if (o.k !== "add") continue;
    let prev = "";
    for (let p = k - 1; p >= 0; p--) { const x = out[p]; if (x.k === "same") { prev = x.b.pos; break; } if (x.k === "add" && (x as { pos?: string }).pos) { prev = (x as { pos?: string }).pos!; break; } }
    let nxt = "";
    for (let p = k + 1; p < out.length; p++) { const x = out[p]; if (x.k === "same") { nxt = x.b.pos; break; } }
    const pos = between(prev, nxt);
    (o as { pos?: string }).pos = pos;
    const id = newId();
    blocks[id] = { id, text: o.text, pos, clock: tick(), peer };
  }
  return { blocks, clock };
}

/** Wire form, size-capped; anything malformed is dropped. */
export function sanitizeDoc(x: unknown, maxBlocks = 5000): BlockDoc | null {
  const o = x as BlockDoc;
  if (!o || typeof o !== "object" || typeof o.clock !== "number" || !o.blocks || typeof o.blocks !== "object") return null;
  const blocks: Record<string, Block> = {};
  let n = 0, size = 0;
  for (const [id, b] of Object.entries(o.blocks)) {
    if (++n > maxBlocks) break;
    if (!b || b.id !== id || typeof b.text !== "string" || typeof b.pos !== "string" || !/^[0-9a-z]{1,64}$/.test(b.pos) || typeof b.clock !== "number" || typeof b.peer !== "string") continue;
    size += b.text.length;
    if (size > 100_000) break;
    blocks[id] = { id, text: b.text.slice(0, 2000), pos: b.pos, clock: b.clock, peer: b.peer.slice(0, 64), deleted: b.deleted ? true : undefined };
  }
  return { blocks, clock: o.clock };
}
