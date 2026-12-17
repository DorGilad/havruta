import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { validateCampaign, validateManifest } from "../src/ads/validate";

const good = { id: "x-1", kind: "house" as const, topics: ["cs"], lang: ["he", "en"], title: { he: "כותרת", en: "Title" }, body: { he: "גוף", en: "Body" }, cta: { he: "לחצו", en: "Go" }, url: "https://example.com" };

describe("ads manifest validator", () => {
  it("accepts the published manifest", () => {
    expect(validateManifest(JSON.parse(readFileSync("public/ads/manifest.json", "utf8"))).ok).toBe(true);
  });
  it("rejects non-https links, HTML and scripts", () => {
    expect(validateCampaign({ ...good, url: "http://example.com" })).toContain("url");
    expect(validateCampaign({ ...good, url: "javascript:alert(1)" })).toContain("url");
    expect(validateCampaign({ ...good, title: { he: "<img src=x onerror=1>", en: "x" } })).toContain("title.he:html");
    expect(validateCampaign({ ...good, body: { he: "ok", en: "<script>x</script>" } })).toContain("body.en:html");
  });
  it("needs both languages, a known topic, and a sponsor name for sponsored cards", () => {
    expect(validateCampaign({ ...good, cta: { he: "לחצו", en: "" } })).toContain("cta.en");
    expect(validateCampaign({ ...good, topics: ["crypto"] })).toContain("topics");
    expect(validateCampaign({ ...good, kind: "sponsored" })).toContain("sponsor");
    expect(validateCampaign(good)).toEqual([]);
  });
});
