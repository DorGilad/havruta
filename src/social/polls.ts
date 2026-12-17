/**
 * Polls in the course feed (signed) and in groups (encrypted with the group key).
 * One vote per person: each voter's latest vote replaces their earlier one, and a vote sent after
 * the poll closed is ignored. Every device counts the same votes the same way, whatever order the
 * relays deliver them in.
 */
export interface PollMeta { options: string[]; multi: boolean; closesAt: number | null } // closesAt: unix seconds
export interface PollVote { c: number[]; at: number; id: string } // choices, created_at, event id (tie-break)
export type PollVotes = Record<string, PollVote>; // voter pubkey -> vote

export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 6;

export function cleanPoll(raw: unknown): PollMeta | undefined {
  const p = raw as Partial<PollMeta>;
  if (!p || !Array.isArray(p.options)) return undefined;
  const options = p.options.filter((o): o is string => typeof o === "string").map((o) => o.trim().slice(0, 120)).filter(Boolean);
  if (options.length < MIN_OPTIONS || options.length > MAX_OPTIONS || new Set(options).size !== options.length) return undefined;
  const closesAt = typeof p.closesAt === "number" && Number.isFinite(p.closesAt) && p.closesAt > 0 ? Math.round(p.closesAt) : null;
  return { options, multi: p.multi === true, closesAt };
}

export function cleanChoices(raw: unknown, poll: PollMeta): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const c = [...new Set(raw.filter((x): x is number => Number.isInteger(x) && x >= 0 && x < poll.options.length))].sort((a, b) => a - b);
  if (!poll.multi && c.length > 1) return undefined;
  return c; // an empty list withdraws the vote
}

export const isClosed = (poll: PollMeta, nowS: number) => poll.closesAt !== null && nowS >= poll.closesAt;

/** Apply one vote. Returns the same object when the vote does not change anything. */
export function applyVote(votes: PollVotes, voter: string, vote: PollVote, poll: PollMeta): PollVotes {
  if (poll.closesAt !== null && vote.at > poll.closesAt) return votes;
  const prev = votes[voter];
  if (prev && (prev.at > vote.at || (prev.at === vote.at && prev.id >= vote.id))) return votes;
  return { ...votes, [voter]: vote };
}

export function tally(poll: PollMeta, votes: PollVotes) {
  const counts = poll.options.map(() => 0);
  let voters = 0;
  for (const v of Object.values(votes)) {
    if (!v.c.length) continue;
    voters++;
    for (const i of v.c) if (i < counts.length) counts[i]++;
  }
  const pct = counts.map((n) => (voters ? Math.round((n / voters) * 100) : 0));
  return { counts, voters, pct };
}
