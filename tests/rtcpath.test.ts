import { describe, expect, it } from "vitest";
import { pathFromStats } from "../src/social/rtc";

const report = (rows: Record<string, unknown>[]) => new Map(rows.map((r) => [r.id as string, r])) as unknown as RTCStatsReport;

describe("study room connection path", () => {
  it("reads relay vs direct from the selected candidate pair", () => {
    const base = [{ id: "T", type: "transport", selectedCandidatePairId: "P" }, { id: "P", type: "candidate-pair", localCandidateId: "L", remoteCandidateId: "R" }];
    expect(pathFromStats(report([...base, { id: "L", type: "local-candidate", candidateType: "relay" }, { id: "R", type: "remote-candidate", candidateType: "srflx" }]))).toBe("turn");
    expect(pathFromStats(report([...base, { id: "L", type: "local-candidate", candidateType: "host" }, { id: "R", type: "remote-candidate", candidateType: "srflx" }]))).toBe("p2p");
    expect(pathFromStats(report([]))).toBeUndefined();
  });
  it("falls back to the nominated succeeded pair (Firefox has no transport stats)", () => {
    expect(pathFromStats(report([{ id: "P", type: "candidate-pair", state: "succeeded", nominated: true, localCandidateId: "L", remoteCandidateId: "R" }, { id: "L", candidateType: "host" }, { id: "R", candidateType: "relay" }]))).toBe("turn");
  });
});
