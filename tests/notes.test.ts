import { describe, expect, it } from "vitest";
import { wikiLinks, backlinks, findByTitle, wikiQuery, withVersion, lineDiff, cheatSheet, MAX_VERSIONS, type Note } from "../src/notes/notes";

const n = (id: string, title: string, body = "", p: Partial<Note> = {}): Note => ({ id, courseId: "c", title, body, tags: [], versions: [], createdAt: 0, updatedAt: 0, ...p });

describe("wiki links", () => {
  it("parses, trims and dedups ignoring case and spaces", () => {
    expect(wikiLinks("ראו [[ דייקסטרה ]] וגם [[BFS]] ו-[[bfs]] [[]] [[a\nb]]")).toEqual(["דייקסטרה", "BFS"]);
  });
  it("backlinks and lookup", () => {
    const notes = [n("1", "Dijkstra"), n("2", "BFS", "compare with [[dijkstra]]"), n("3", "x", "[[Dijkstra]]", { deleted: true })];
    expect(backlinks(notes, notes[0]).map((x) => x.id)).toEqual(["2"]);
    expect(findByTitle(notes, " DIJKSTRA ")?.id).toBe("1");
  });
  it("query at the cursor", () => {
    expect(wikiQuery("see [[Dij", 9)).toBe("Dij");
    expect(wikiQuery("see [[Dij]] x", 13)).toBeNull();
  });
});

describe("versions", () => {
  it("skips small quick edits, keeps big ones, trims to 20", () => {
    let v = withVersion([], "hello", "hello!", 1000);
    expect(v).toHaveLength(1); // first version always (stale)
    v = withVersion(v, "hello!", "hello!!", 2000);
    expect(v).toHaveLength(1);
    v = withVersion(v, "hello!!", "x".repeat(60), 3000);
    expect(v).toHaveLength(2);
    for (let i = 0; i < 30; i++) v = withVersion(v, `body ${i}`, `body ${i}` + "y".repeat(50), 4000 + i);
    expect(v).toHaveLength(MAX_VERSIONS);
    expect(v.at(-1)!.body).toBe("body 29");
  });
  it("time gap alone makes a version", () => {
    const v = withVersion([{ at: 0, body: "a" }], "ab", "abc", 11 * 60_000);
    expect(v).toHaveLength(2);
  });
});

describe("diff", () => {
  it("marks added and removed lines", () => {
    const d = lineDiff("a\nb\nc", "a\nc\nd");
    expect(d.map((x) => x.kind + x.text)).toEqual(["samea", "delb", "samec", "addd"]);
  });
});

describe("cheat sheet", () => {
  it("only pinned, grouped by unit, no-unit last", () => {
    const g = cheatSheet([n("1", "b", "", { pinToCheatSheet: true }), n("2", "z", "", { pinToCheatSheet: true, unit: "גרפים" }), n("3", "a", "", { pinToCheatSheet: true, unit: "גרפים" }), n("4", "q")]);
    expect(g.map((x) => x.unit)).toEqual(["גרפים", ""]);
    expect(g[0].notes.map((x) => x.title)).toEqual(["a", "z"]);
    expect(cheatSheet([n("2", "z", "", { pinToCheatSheet: true, unit: "u" })], "other")).toEqual([]);
  });
});
