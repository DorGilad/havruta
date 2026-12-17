import { describe, expect, it } from "vitest";
import { SITE_URL, carriesGroupKey, whatsappUrl } from "../src/social/share";

describe("WhatsApp sharing", () => {
  it("encodes Hebrew text, quotes and the link into one wa.me URL", () => {
    const u = new URL(whatsappUrl(`הצטרפו לקורס חדו"א & עוד: ${SITE_URL}`));
    expect(u.origin).toBe("https://wa.me");
    expect(u.searchParams.get("text")).toBe(`הצטרפו לקורס חדו"א & עוד: ${SITE_URL}`);
  });
  it("spots group links that carry the key", () => {
    expect(carriesGroupKey("https://havruta-app.github.io/#join=abc")).toBe(true);
    expect(carriesGroupKey(SITE_URL)).toBe(false);
  });
});
