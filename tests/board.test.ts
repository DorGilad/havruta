import { describe, expect, it } from "vitest";
import { addStroke, cleanStroke, clearBoard, emptyBoard, mergeBoard, removeStroke, thin, type Stroke } from "../src/social/board";

const st = (id: string, ts: number, pts = [10, 10, 20, 20]): Stroke => ({ id, ts, c: 0, w: 3, pts });

describe("shared whiteboard", () => {
  it("reaches the same board whatever order strokes arrive in", () => {
    const a = [st("a", 1), st("b", 2), st("c", 3)];
    const x = a.reduce(addStroke, emptyBoard());
    const y = [...a].reverse().reduce(addStroke, emptyBoard());
    expect(x.strokes.map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(y.strokes.map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(addStroke(x, st("a", 1)).strokes).toHaveLength(3); // duplicates ignored
  });

  it("clear removes earlier strokes, also ones that arrive late", () => {
    let b = [st("a", 1), st("b", 5)].reduce(addStroke, emptyBoard());
    b = clearBoard(b, 3);
    expect(b.strokes.map((s) => s.id)).toEqual(["b"]);
    expect(addStroke(b, st("late", 2)).strokes.map((s) => s.id)).toEqual(["b"]);
    expect(clearBoard(b, 2)).toBe(b); // an older clear changes nothing
  });

  it("undo removes one stroke for good, even if it arrives again", () => {
    let b = [st("a", 1), st("b", 2)].reduce(addStroke, emptyBoard());
    b = removeStroke(b, "a");
    expect(addStroke(b, st("a", 1)).strokes.map((s) => s.id)).toEqual(["b"]);
  });

  it("merges a snapshot from an earlier peer, keeping my own strokes", () => {
    const mine = addStroke(emptyBoard(), st("m", 10));
    const merged = mergeBoard(mine, { strokes: [st("p1", 4), st("p2", 12), { id: "bad", ts: 1, pts: [1] }], clearedAt: 5, removed: [] });
    expect(merged.strokes.map((s) => s.id)).toEqual(["m", "p2"]);
  });

  it("accepts only well-formed strokes and keeps them on the canvas", () => {
    expect(cleanStroke({ id: "x", ts: 1, c: 0, w: 3, pts: [1, 2, 3] })).toBeNull();
    expect(cleanStroke({ id: "x", ts: 1, c: 0, w: 3, pts: [1, "a"] })).toBeNull();
    expect(cleanStroke({ id: "x", ts: 1, c: 99, w: 500, pts: [-5, 2000, 3.4, 4] })).toEqual({ id: "x", ts: 1, c: 0, w: 40, marker: false, pts: [0, 1000, 3, 4] });
  });

  it("thins points but keeps both ends", () => {
    const pts = [0, 0, 1, 0, 2, 0, 3, 0, 10, 0, 11, 0];
    const out = thin(pts, 2);
    expect(out.slice(0, 2)).toEqual([0, 0]);
    expect(out.slice(-2)).toEqual([11, 0]);
    expect(out.length).toBeLessThan(pts.length);
  });
});
