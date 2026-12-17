import "fake-indexeddb/auto";
import { describe, expect, it, vi, beforeEach } from "vitest";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
vi.stubGlobal("document", { hidden: false });

const { getRun, msLeft, mmss, pauseFocus, resumeFocus, startFocus, stopFocus, tick } = await import("../src/planner/focusRun");
const { db } = await import("../src/db/db");

describe("focus timer store", () => {
  beforeEach(async () => { store.set("havruta.focus.muted", "1"); await stopFocus(); await db.studySessions.clear(); });

  it("formats time", () => { expect(mmss(18 * 60_000 + 42_000)).toBe("18:42"); expect(mmss(0)).toBe("00:00"); });

  it("survives a reload: the run is kept in storage", () => {
    startFocus({ workMin: 25, restMin: 5, courseId: "c1" }, 1_000);
    expect(JSON.parse(store.get("havruta.focus.run")!)).toMatchObject({ phase: "work", endsAt: 1_000 + 25 * 60_000, courseId: "c1" });
  });

  it("pauses and resumes keeping the time left", () => {
    startFocus({ workMin: 10, restMin: 2 }, 0);
    pauseFocus(4 * 60_000);
    expect(msLeft(getRun(), 9e9)).toBe(6 * 60_000);
    resumeFocus(100 * 60_000);
    expect(getRun()!.endsAt).toBe(106 * 60_000);
  });

  it("moves to the break when work ends, logs the minutes, and ends after the break", async () => {
    startFocus({ workMin: 1, restMin: 1, courseId: "c1" }, 0);
    tick(30_000);
    expect(getRun()!.phase).toBe("work");
    tick(60_000);
    expect(getRun()!.phase).toBe("rest");
    await new Promise((r) => setTimeout(r, 20));
    const logged = await db.studySessions.toArray();
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ minutes: 1, courseId: "c1" });
    tick(60_000 + 61_000);
    expect(getRun()).toBeNull();
    expect(store.has("havruta.focus.run")).toBe(false);
  });

  it("stopping mid-work logs only the minutes worked", async () => {
    startFocus({ workMin: 50, restMin: 10 }, 0);
    await stopFocus(20 * 60_000);
    expect((await db.studySessions.toArray())[0].minutes).toBe(20);
  });
});
