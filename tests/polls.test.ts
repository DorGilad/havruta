import { describe, expect, it } from "vitest";
import { applyVote, cleanChoices, cleanPoll, isClosed, tally, type PollVotes } from "../src/social/polls";

const poll = cleanPoll({ options: ["מועד א׳", "מועד ב׳", "שניהם"], multi: false, closesAt: 2000 })!;

describe("polls", () => {
  it("accepts 2–6 distinct options and rejects the rest", () => {
    expect(poll.options).toHaveLength(3);
    expect(cleanPoll({ options: ["a"] })).toBeUndefined();
    expect(cleanPoll({ options: ["a", "a"] })).toBeUndefined();
    expect(cleanPoll({ options: ["1", "2", "3", "4", "5", "6", "7"] })).toBeUndefined();
    expect(cleanPoll({ options: ["a", " ", "b"] })?.options).toEqual(["a", "b"]);
    expect(cleanPoll({ options: ["a", "b"], closesAt: "soon" })?.closesAt).toBeNull();
  });

  it("checks choices against the poll", () => {
    expect(cleanChoices([0, 1], poll)).toBeUndefined(); // single choice
    expect(cleanChoices([7], poll)).toEqual([]);
    expect(cleanChoices([2, 2], poll)).toEqual([2]);
    expect(cleanChoices([2, 0], { ...poll, multi: true })).toEqual([0, 2]);
    expect(cleanChoices("0", poll)).toBeUndefined();
  });

  it("counts one vote per person, the latest one, in any arrival order", () => {
    const votes = [
      ["alice", { c: [0], at: 100, id: "a1" }],
      ["alice", { c: [1], at: 200, id: "a2" }],
      ["bob", { c: [1], at: 150, id: "b1" }],
      ["bob", { c: [1], at: 150, id: "b1" }], // relay echo
    ] as const;
    const fwd = votes.reduce((v, [who, x]) => applyVote(v, who, { ...x, c: [...x.c] }, poll), {} as PollVotes);
    const back = [...votes].reverse().reduce((v, [who, x]) => applyVote(v, who, { ...x, c: [...x.c] }, poll), {} as PollVotes);
    expect(fwd).toEqual(back);
    expect(tally(poll, fwd)).toEqual({ counts: [0, 2, 0], voters: 2, pct: [0, 100, 0] });
  });

  it("ignores votes sent after the poll closed, and a withdrawn vote counts no one", () => {
    let v = applyVote({}, "alice", { c: [0], at: 1000, id: "x" }, poll);
    v = applyVote(v, "alice", { c: [2], at: 2500, id: "y" }, poll);
    expect(v.alice.c).toEqual([0]);
    v = applyVote(v, "alice", { c: [], at: 1500, id: "z" }, poll);
    expect(tally(poll, v).voters).toBe(0);
    expect(isClosed(poll, 1999)).toBe(false);
    expect(isClosed(poll, 2000)).toBe(true);
  });

  it("gives percentages of voters in multiple choice", () => {
    const multi = { ...poll, multi: true, closesAt: null };
    let v = applyVote({}, "a", { c: [0, 1], at: 1, id: "1" }, multi);
    v = applyVote(v, "b", { c: [0], at: 1, id: "2" }, multi);
    expect(tally(multi, v)).toEqual({ counts: [2, 1, 0], voters: 2, pct: [100, 50, 0] });
  });
});

describe("changing a vote quickly", () => {
  it("a vote one second newer always replaces the earlier one, whatever the ids", () => {
    let v = applyVote({}, "me", { c: [0], at: 100, id: "zzzz" }, poll);
    v = applyVote(v, "me", { c: [2], at: 101, id: "aaaa" }, poll);
    expect(v.me.c).toEqual([2]);
  });
});
