import { describe, expect, it } from "vitest";
import { cleanCard, columnCards, mergeBoard, mergeCard, newCard, orderBetween, setField, type KBoard } from "../src/social/kanban";
import { decryptForGroup, encryptForGroup } from "../src/social/nostr";

const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));

describe("group exam board", () => {
  it("keeps both people's edits to different fields of one card", () => {
    const c = newCard("card-1", "שחזור 2025 א׳", "aa", 1000);
    const noa = setField(c, "assignee", "נועה", "aa", 2000);
    const itay = setField(c, "col", "writing", "bb", 2001);
    const one = mergeCard(noa, itay), two = mergeCard(itay, noa);
    expect(one).toEqual(two);
    expect(one.assignee.v).toBe("נועה");
    expect(one.col.v).toBe("writing");
  });

  it("settles the same field the same way everywhere: newer wins, then the larger author", () => {
    const c = newCard("card-2", "x", "aa", 1000);
    const a = setField(c, "title", "A", "aa", 3000), b = setField(c, "title", "B", "bb", 3000);
    expect(mergeCard(a, b).title.v).toBe("B");
    expect(mergeCard(b, a).title.v).toBe("B");
    const later = setField(c, "title", "C", "aa", 4000);
    expect(mergeCard(later, b).title.v).toBe("C");
  });

  it("moves a field forward even with a slow clock", () => {
    const c = newCard("card-3", "x", "aa", 5000);
    expect(setField(c, "col", "done", "bb", 10).col.ts).toBe(5001);
  });

  it("does not bring a deleted card back when an older edit arrives later", () => {
    const c = newCard("card-4", "x", "aa", 1000);
    const edited = setField(c, "title", "y", "bb", 2000);
    const gone = setField(c, "deleted", true, "aa", 3000);
    let board: KBoard = mergeBoard({}, [gone]);
    board = mergeBoard(board, [edited]);
    expect(board["card-4"].deleted.v).toBe(true);
    expect(board["card-4"].title.v).toBe("y");
    expect(columnCards(board, "todo")).toHaveLength(0);
  });

  it("orders cards in a column", () => {
    const a = newCard("card-a", "a", "aa", 1, "todo", 1), b = newCard("card-b", "b", "aa", 1, "todo", 2);
    const mid = newCard("card-m", "m", "aa", 1, "todo", orderBetween(1, 2));
    expect(columnCards(mergeBoard({}, [b, mid, a]), "todo").map((c) => c.id)).toEqual(["card-a", "card-m", "card-b"]);
    expect(orderBetween(undefined, 5)).toBe(4);
    expect(orderBetween(5, undefined)).toBe(6);
  });

  it("rejects malformed cards and unsafe links from the network", () => {
    const c = newCard("card-5", "x", "aa", 1000);
    expect(cleanCard(JSON.parse(JSON.stringify(c)))).toEqual(c);
    expect(cleanCard({ ...c, id: "../x" })).toBeNull();
    expect(cleanCard({ ...c, col: { v: "trash", ts: 1, by: "a" } })).toBeNull();
    expect(cleanCard({ ...c, due: { v: "tomorrow", ts: 1, by: "a" } })).toBeNull();
    expect(cleanCard({ ...c, link: { v: "javascript:alert(1)", ts: 1, by: "a" } })?.link.v).toBe("");
    expect(cleanCard({ ...c, link: { v: "https://drive.example/x", ts: 1, by: "a" } })?.link.v).toBe("https://drive.example/x");
  });

  it("travels encrypted with the group key and opens only with it", async () => {
    const c = newCard("card-6", "סיכום הרצאה 9", "aa", 1000);
    const sealed = await encryptForGroup(key, JSON.stringify({ cards: [c] }));
    expect(sealed).not.toContain("הרצאה");
    const back = JSON.parse(await decryptForGroup(key, sealed)).cards.map(cleanCard);
    expect(back[0]).toEqual(c);
    const other = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
    await expect(decryptForGroup(other, sealed)).rejects.toThrow();
  });
});
