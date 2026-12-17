import { describe, expect, it } from "vitest";
import { generateSecretKey, getPublicKey } from "nostr-tools";
import { courseScope, keysFromProfile, makeStaffLine, staffStatus } from "../src/social/staffKey";

const norm = (s: string) => s.trim().toLowerCase();

describe("key-bound staff verification", () => {
  const sk = generateSecretKey();
  const pk = getPublicKey(sk);

  it("accepts a line made for this course and Moodle user", async () => {
    const line = await makeStaffLine(sk, pk, "course-a", 42);
    expect(line.startsWith(`havruta-staff-v1:${pk}:${await courseScope("course-a")}:`)).toBe(true);
    expect(await keysFromProfile(`<p>Office hours Sunday</p><p>${line}</p>`, "course-a", 42)).toEqual([pk]);
  });

  it("rejects the line in another course, for another user, or with a tampered signature", async () => {
    const line = await makeStaffLine(sk, pk, "course-a", 42);
    expect(await keysFromProfile(line, "course-b", 42)).toEqual([]);
    expect(await keysFromProfile(line, "course-a", 43)).toEqual([]);
    const bad = line.slice(0, -1) + (line.endsWith("0") ? "1" : "0");
    expect(await keysFromProfile(bad, "course-a", 42)).toEqual([]);
    // someone else's key with a signature copied from the real line
    const other = getPublicKey(generateSecretKey());
    expect(await keysFromProfile(line.replace(pk, other), "course-a", 42)).toEqual([]);
  });

  it("finds several course lines pasted one under another", async () => {
    const a = await makeStaffLine(sk, pk, "course-a", 42);
    const b = await makeStaffLine(sk, pk, "course-b", 42);
    expect(await keysFromProfile(`${a}\n${b}`, "course-b", 42)).toEqual([pk]);
  });

  it("tells verified, name-only and impostor apart", () => {
    const keys = { [pk]: "Prof. Cohen" };
    const roster = ["prof. cohen", "dana ta"];
    expect(staffStatus("Prof. Cohen", pk, roster, keys, norm)).toBe("verified");
    expect(staffStatus(undefined, pk, roster, keys, norm)).toBe("verified");
    expect(staffStatus("Prof. Cohen", "f".repeat(64), roster, keys, norm)).toBe("impostor");
    expect(staffStatus("Dana TA", "e".repeat(64), roster, keys, norm)).toBe("name");
    expect(staffStatus("Some Student", "e".repeat(64), roster, keys, norm)).toBe("none");
  });

  it("ignores keys that aren't from staff profiles: a student's own profile line proves nothing", () => {
    // refreshStaffRoster only reads staff profiles, so a student's key never reaches `keys`.
    expect(staffStatus("Prof. Cohen", "a".repeat(64), ["prof. cohen"], {}, norm)).toBe("name");
  });
});
