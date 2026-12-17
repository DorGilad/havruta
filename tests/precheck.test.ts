import { describe, expect, it } from "vitest";
import { checkUrl, precheck, precheckAdvice } from "../src/moodle/precheck";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
function fake(config: Record<string, unknown> | "throw" | "html", opts: { tokenThrows?: boolean } = {}): typeof fetch {
  return (async (url: string) => {
    if (url.includes("service-nologin")) {
      if (config === "throw") throw new TypeError("Failed to fetch");
      if (config === "html") return new Response("<html>not moodle</html>", { status: 404 });
      return json([{ error: false, data: config }]);
    }
    if (url.includes("token.php")) { if (opts.tokenThrows) throw new TypeError("Failed to fetch"); return json({ error: "x", errorcode: "missingparam" }); }
    return json({ exception: "moodle_exception", errorcode: "invalidtoken" });
  }) as unknown as typeof fetch;
}

describe("address check before connecting", () => {
  it("rejects bad and non-https addresses", () => {
    expect(checkUrl("moodle").code).toBe("BAD_URL");
    expect(checkUrl("http://moodle.example.ac.il").code).toBe("NOT_HTTPS");
    expect(checkUrl("https://moodle.example.ac.il").status).toBe("ok");
  });

  it("reads the public config: browser login site", async () => {
    const r = await precheck("https://m.example.ac.il", { fetchImpl: fake({ wwwroot: "https://m.example.ac.il", enablewebservices: 1, enablemobilewebservice: 1, typeoflogin: 2 }) });
    expect(r.results.map((x) => x.status)).toEqual(["ok", "ok", "ok", "ok", "ok", "ok"]);
    expect(r.loginType).toBe("browser");
    expect(precheckAdvice(r)).toBe("BROWSER_LOGIN");
  });

  it("app login type suggests password or sign out and in again", async () => {
    const r = await precheck("https://m.example.ac.il", { fetchImpl: fake({ enablewebservices: 1, enablemobilewebservice: 1, typeoflogin: 1 }) });
    expect(precheckAdvice(r)).toBe("RELOGIN");
  });

  it("explains mobile access turned off", async () => {
    const r = await precheck("https://m.example.ac.il", { fetchImpl: fake({ enablewebservices: 1, enablemobilewebservice: 0, typeoflogin: 2 }) });
    expect(precheckAdvice(r)).toBe("MOBILE_OFF");
  });

  it("network or CORS failure, not-Moodle and partly blocked", async () => {
    expect(precheckAdvice(await precheck("https://m.example.ac.il", { fetchImpl: fake("throw") }))).toBe("UNREACHABLE");
    expect(precheckAdvice(await precheck("https://m.example.ac.il", { fetchImpl: fake("html") }))).toBe("NOT_MOODLE");
    expect(precheckAdvice(await precheck("https://m.example.ac.il", { fetchImpl: fake({ enablewebservices: 1, enablemobilewebservice: 1, typeoflogin: 2 }, { tokenThrows: true }) }))).toBe("BLOCKED");
  });

  it("goes through a personal proxy when one is set", async () => {
    const seen: string[] = [];
    const f = (async (u: string) => { seen.push(u); return json([{ error: false, data: { enablewebservices: 1, enablemobilewebservice: 1, typeoflogin: 2 } }]); }) as unknown as typeof fetch;
    await precheck("https://m.example.ac.il/", { fetchImpl: f, proxyUrl: "https://p.example.workers.dev" });
    expect(seen[0]).toMatch(/^https:\/\/p\.example\.workers\.dev\/\?target=https%3A%2F%2Fm\.example\.ac\.il&path=\/lib\/ajax\/service-nologin\.php/);
  });
});
