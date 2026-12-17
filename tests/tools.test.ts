import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error plain ESM tool scripts without types
import { compare, hardcoded } from "../tools/check-i18n.mjs";
// @ts-expect-error plain ESM tool scripts without types
import { initialAssets, overBudget } from "../tools/check-bundle.mjs";
// @ts-expect-error plain ESM tool scripts without types
import { manifestFor } from "../tools/pack-extension.mjs";

describe("i18n check", () => {
  it("flags missing keys, empty values and placeholder mismatches", () => {
    const r = compare({ a: "שלום {{name}}", b: "", c: { d: "x" }, n_one: "אחד", n_two: "שניים", n_other: "{{count}}" }, { a: "Hi {{who}}", b: "B", n_one: "one", n_other: "{{count}}" });
    expect([...r.problems].sort()).toEqual(["empty in he: b", "missing in en: c.d", "placeholders differ: a (he: name / en: who)"]);
  });
  it("passes for the real dictionaries", () => {
    const he = JSON.parse(readFileSync("src/i18n/he.json", "utf8"));
    const en = JSON.parse(readFileSync("src/i18n/en.json", "utf8"));
    expect(compare(he, en).problems).toEqual([]);
  });
  it("spots JSX text that skips t()", () => {
    expect(hardcoded("<p>שלום עולם</p><span>{t('x')}</span><b>getKV</b>")).toEqual(["שלום עולם"]);
  });
});

describe("bundle check", () => {
  it("reads the first-screen assets from index.html", () => {
    expect(initialAssets('<script src="./assets/index-a.js"></script><link rel="modulepreload" href="./assets/v-b.js"><link href="./assets/index-c.css"><link href="./favicon.svg">')).toEqual(["assets/index-a.js", "assets/v-b.js", "assets/index-c.css"]);
  });
  it("reports what is over budget", () => {
    expect(overBudget({ jsRaw: 10, jsGzip: 5, cssRaw: 1, cssGzip: 1 }, { jsRaw: 9, jsGzip: 5, cssRaw: 1, cssGzip: 1 })).toEqual(["jsRaw"]);
  });
});

describe("extension packages", () => {
  const src = JSON.parse(readFileSync("extension/manifest.json", "utf8"));
  it("Chromium: service worker, no Firefox keys, no localhost", () => {
    const m = manifestFor(src, "chromium");
    expect(m.background).toEqual({ service_worker: "background.js", type: "module" });
    expect(m.browser_specific_settings).toBeUndefined();
    expect(JSON.stringify(m)).not.toContain("localhost");
    expect(m.manifest_version).toBe(3);
  });
  it("Firefox: background scripts and a gecko id", () => {
    const m = manifestFor(src, "firefox");
    expect(m.background).toEqual({ scripts: ["background.js"], type: "module" });
    expect(m.browser_specific_settings.gecko.id).toMatch(/@/);
    expect(m.minimum_chrome_version).toBeUndefined();
    expect(JSON.stringify(m)).not.toContain("127.0.0.1");
  });
  it("the source manifest is not changed by packing", () => {
    manifestFor(src, "firefox");
    expect(src.background.service_worker).toBe("background.js");
  });
});
