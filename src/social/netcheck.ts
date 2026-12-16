/**
 * Network check for the parts that leave the browser without Moodle:
 *  - each Nostr relay: reachable, answers a query, and echoes back an event we publish (round trip);
 *  - WebRTC: which ICE candidate types this network yields, and whether the NAT looks symmetric
 *    (then direct peer connections usually fail without a TURN server).
 * The report has no IP addresses or keys.
 */
import { finalizeEvent, generateSecretKey, getPublicKey } from "nostr-tools";
import { relays } from "./nostr";

export interface NetResult { id: string; label: string; ok: boolean; warn?: boolean; detail: string; ms?: number }

const TEST_KIND = 25051; // ephemeral: relays forward it and do not keep it

export function checkRelay(url: string, timeoutMs = 8000): Promise<NetResult> {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const ms = () => Math.round(performance.now() - t0);
    let ws: WebSocket;
    let stage = "connect";
    const done = (ok: boolean, detail: string, warn = false) => {
      clearTimeout(timer);
      try { ws.close(); } catch { /* closed */ }
      resolve({ id: `relay:${url}`, label: url.replace(/^wss:\/\//, ""), ok, warn, detail, ms: ms() });
    };
    const timer = setTimeout(() => done(false, `timeout at ${stage}`), timeoutMs);
    try { ws = new WebSocket(url); } catch { return done(false, "invalid URL"); }
    const sk = generateSecretKey();
    const pk = getPublicKey(sk);
    const sub = `chk${Math.random().toString(36).slice(2, 8)}`;
    let connectMs = 0;
    ws.onerror = () => done(false, `cannot connect (${stage})`);
    ws.onopen = () => {
      connectMs = ms();
      stage = "query";
      ws.send(JSON.stringify(["REQ", sub, { kinds: [TEST_KIND], authors: [pk] }]));
    };
    ws.onmessage = (m) => {
      let msg: unknown[];
      try { msg = JSON.parse(m.data); } catch { return; }
      if (msg[0] === "EOSE" && msg[1] === sub && stage === "query") {
        stage = "echo";
        const ev = finalizeEvent({ kind: TEST_KIND, created_at: Math.floor(Date.now() / 1000), tags: [["t", "havruta-check"]], content: "ping" }, sk);
        ws.send(JSON.stringify(["EVENT", ev]));
      } else if (msg[0] === "OK" && msg[2] === false) {
        done(false, `relay refused the event: ${String(msg[3] ?? "").slice(0, 80)}`);
      } else if (msg[0] === "EVENT" && msg[1] === sub) {
        done(true, `connect ${connectMs} ms, round trip OK`);
      } else if (msg[0] === "NOTICE" && stage !== "echo") {
        // keep waiting; some relays send notices on connect
      } else if (msg[0] === "CLOSED" && msg[1] === sub) {
        done(false, `subscription closed: ${String(msg[2] ?? "").slice(0, 80)}`);
      }
    };
  });
}

/** Gather ICE candidates against two STUN servers. Different public ports per server means a symmetric NAT. */
export async function checkWebRtc(timeoutMs = 6000): Promise<NetResult[]> {
  if (typeof RTCPeerConnection === "undefined") return [{ id: "rtc", label: "WebRTC", ok: false, detail: "not supported in this browser" }];
  const gather = (stun: string) => new Promise<{ types: Set<string>; mapped: Set<string> }>((resolve) => {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: stun }] });
    const types = new Set<string>();
    const mapped = new Set<string>();
    const finish = () => { pc.close(); resolve({ types, mapped }); };
    const timer = setTimeout(finish, timeoutMs);
    pc.onicecandidate = (e) => {
      if (!e.candidate) { clearTimeout(timer); finish(); return; }
      const c = e.candidate;
      const type = c.type ?? /typ (\w+)/.exec(c.candidate)?.[1] ?? "?";
      types.add(type);
      if (type === "srflx" && c.port) mapped.add(String(c.port)); // compared, never reported
    };
    pc.createDataChannel("probe");
    pc.createOffer().then((o) => pc.setLocalDescription(o)).catch(finish);
  });
  const t0 = performance.now();
  const [a, b] = await Promise.all([gather("stun:stun.l.google.com:19302"), gather("stun:stun.cloudflare.com:3478")]);
  const ms = Math.round(performance.now() - t0);
  const all = new Set([...a.types, ...b.types]);
  const srflx = all.has("srflx");
  const out: NetResult[] = [{
    id: "rtc", label: "WebRTC / STUN", ok: srflx, ms,
    detail: srflx ? `candidates: ${[...all].join(", ")}` : `no public candidate (${[...all].join(", ") || "none"}): UDP may be blocked; rooms need a TURN server here`,
  }];
  if (srflx && a.mapped.size && b.mapped.size) {
    const symmetric = ![...a.mapped].some((p) => b.mapped.has(p));
    out.push({ id: "nat", label: "NAT", ok: !symmetric, warn: symmetric, detail: symmetric ? "symmetric NAT: direct connections often fail; try another network or set a TURN server" : "direct connections should work" });
  }
  return out;
}

export async function netCheck(onStep?: (r: NetResult) => void): Promise<NetResult[]> {
  const urls = await relays();
  const results: NetResult[] = [];
  const relayResults = await Promise.all(urls.map((u) => checkRelay(u).then((r) => { onStep?.(r); return r; })));
  results.push(...relayResults);
  const okRelays = relayResults.filter((r) => r.ok).length;
  results.push({ id: "relays", label: "Feed relays", ok: okRelays > 0, warn: okRelays === 1, detail: `${okRelays} of ${urls.length} relays work${okRelays === 0 ? ": the feed and rooms cannot sync on this network" : ""}` });
  for (const r of await checkWebRtc()) { results.push(r); onStep?.(r); }
  return results;
}

export function netReportText(results: NetResult[]): string {
  return ["Havruta · network check", `app: ${__APP_VERSION__}`, `browser: ${navigator.userAgent.replace(/\(.*?\)/g, "").trim().slice(0, 120)}`, "",
    ...results.map((r) => `${r.ok ? (r.warn ? "WARN" : "OK  ") : "FAIL"} ${r.label}${r.ms ? ` (${r.ms} ms)` : ""} — ${r.detail}`)].join("\n");
}
