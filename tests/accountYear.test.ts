import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { accountLabel, siteKey, siteYear } from "../src/moodle/institutions";
import { accountIdFor } from "../src/moodle/sync";
import { db } from "../src/db/db";

describe("which year an account belongs to", () => {
  it("reads the year from the address by each institution's pattern", () => {
    expect(siteYear("il-tau", "https://moodle.tau.ac.il/2026")).toBe("2026");
    expect(siteYear("il-tau", "https://moodle.tau.ac.il/2025/")).toBe("2025");
    expect(siteYear("il-technion", "https://moodle26.technion.ac.il")).toBe("2026");
    expect(siteYear("il-haifa", "https://mw25.haifa.ac.il/")).toBe("2025");
    expect(siteYear("il-tau", "https://moodle.tau.ac.il")).toBeNull();
    expect(siteYear("demo", "https://sandbox.moodledemo.net")).toBeNull();
    expect(siteYear("nope", "https://x.example")).toBeNull();
  });
  it("names accounts with the year in both languages", () => {
    expect(accountLabel({ institutionId: "il-tau", siteUrl: "https://moodle.tau.ac.il/2026" }, "he")).toBe("אוניברסיטת תל אביב · 2026");
    expect(accountLabel({ institutionId: "il-tau", siteUrl: "https://moodle.tau.ac.il/2025" }, "en")).toBe("Tel Aviv University · 2025");
    expect(accountLabel({ institutionId: "custom-x", siteUrl: "https://lms.example.edu/moodle/" }, "he")).toBe("lms.example.edu/moodle");
  });
  it("keeps two years of one institution apart even with the same user number", async () => {
    await db.accounts.clear();
    const a26 = await accountIdFor("il-tau", 77, "https://moodle.tau.ac.il/2026");
    expect(a26).toBe("il-tau:77");
    await db.accounts.put({ id: a26, institutionId: "il-tau", userId: 77, fullname: "x", siteUrl: "https://moodle.tau.ac.il/2026", tokenRef: "t", createdAt: 1 });
    expect(await accountIdFor("il-tau", 77, "https://moodle.tau.ac.il/2026/")).toBe("il-tau:77"); // reconnecting the same site
    const a25 = await accountIdFor("il-tau", 77, "https://moodle.tau.ac.il/2025");
    expect(a25).toBe("il-tau@moodle-tau-ac-il-2025:77");
    await db.accounts.put({ id: a25, institutionId: "il-tau", userId: 77, fullname: "x", siteUrl: "https://moodle.tau.ac.il/2025", tokenRef: "t", createdAt: 1 });
    expect(await accountIdFor("il-tau", 77, "https://moodle.tau.ac.il/2025")).toBe(a25); // and again later
    expect(siteKey("https://WWW.Moodle.tau.ac.il/2025/")).toBe("moodle.tau.ac.il/2025");
  });
});
