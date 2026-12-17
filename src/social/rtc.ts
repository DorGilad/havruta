/**
 * Live study rooms: a WebRTC mesh between members of one study group.
 * Signaling travels as ephemeral Nostr events whose content is encrypted with the group key,
 * so only people holding the invite link can find or join the room. Media and data go
 * peer to peer (DTLS-SRTP); nothing passes through a Havruta server.
 */
import { finalizeEvent, generateSecretKey, verifyEvent, type Event } from "nostr-tools";
import type { Group } from "../db/db";
import { edit, emptyDoc, merge, sanitizeDoc, toText, type BlockDoc } from "./blockdoc";
import { addStroke, cleanStroke, clearBoard, emptyBoard, mergeBoard, removeStroke, type Board, type Stroke } from "./board";
import { vault } from "../crypto/vault";
import { sha256Hex } from "../crypto/hash";
import { decryptForGroup, encryptForGroup, getPool, relays } from "./nostr";

const SIGNAL_KIND = 25050; // ephemeral range: relays forward it but do not store it
const HELLO_EVERY = 8_000;
const PEER_TIMEOUT = 25_000;
const MAX_AGE = 60_000;
export const FOCUS_MIN = 25;
export const BREAK_MIN = 5;
export const MESH_LIMIT = 6;

// ---------- signaling ----------

export type SignalMsg =
  | { type: "hello"; from: string; name: string; ts: number }
  | { type: "bye"; from: string; ts: number }
  | { type: "signal"; from: string; name: string; to: string; ts: number; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit | null };

export interface SignalTransport {
  send(msg: SignalMsg): Promise<void>;
  /** Returns an unsubscribe function. */
  listen(onMsg: (m: SignalMsg) => void): () => void;
}

export async function roomTag(groupId: string) { return (await sha256Hex(`havruta-rtc:${groupId}`)).slice(0, 32); }

/** Signaling over public Nostr relays. A throwaway key signs the events, so presence is not tied to the user's feed identity. */
export async function nostrTransport(group: Group): Promise<SignalTransport> {
  const tag = await roomTag(group.id);
  const sk = generateSecretKey();
  const urls = await relays();
  const pool = getPool();
  return {
    async send(msg) {
      const content = await encryptForGroup(group.key, JSON.stringify(msg));
      const ev = finalizeEvent({ kind: SIGNAL_KIND, created_at: Math.floor(Date.now() / 1000), tags: [["t", "havruta-rtc"], ["g", tag]], content }, sk);
      await Promise.allSettled(pool.publish(urls, ev));
    },
    listen(onMsg) {
      const seen = new Set<string>();
      const sub = pool.subscribeMany(urls, { kinds: [SIGNAL_KIND], "#g": [tag], since: Math.floor(Date.now() / 1000) - 30 }, {
        onevent: async (ev: Event) => {
          if (seen.has(ev.id) || !verifyEvent(ev)) return;
          seen.add(ev.id);
          try { onMsg(JSON.parse(await decryptForGroup(group.key, ev.content))); } catch { /* not for this group */ }
        },
      });
      return () => sub.close();
    },
  };
}

/** Who is in the room right now, without joining it. */
export async function watchPresence(group: Group, onCount: (names: string[]) => void): Promise<() => void> {
  const t = await nostrTransport(group);
  const seen = new Map<string, { name: string; at: number }>();
  const report = () => {
    const now = Date.now();
    for (const [id, p] of seen) if (now - p.at > PEER_TIMEOUT) seen.delete(id);
    onCount([...seen.values()].map((p) => p.name));
  };
  const stop = t.listen((m) => {
    if (Date.now() - m.ts > MAX_AGE) return;
    if (m.type === "hello") seen.set(m.from, { name: m.name, at: Date.now() });
    if (m.type === "bye") seen.delete(m.from);
    report();
  });
  const timer = setInterval(report, 5_000);
  return () => { stop(); clearInterval(timer); };
}

// ---------- room state shared over data channels ----------

export interface TimerState { phase: "focus" | "break"; running: boolean; /** ms left, when paused */ remainingMs: number; /** local clock, when running */ endsAt: number; ts: number }
export interface NotesState { text: string; ts: number; by: string }
export interface ChatLine { id: string; from: string; name: string; text: string; ts: number; mine: boolean }

type DataMsg =
  | { t: "state"; notes: NotesState; timer: WireTimer; doc?: BlockDoc }
  | { t: "chat"; id: string; name: string; text: string; ts: number }
  /** `doc` is the per-line merge state; `notes` keeps whole text for peers on an older version. */
  | { t: "notes"; notes: NotesState; doc?: BlockDoc }
  | { t: "timer"; timer: WireTimer }
  | { t: "muteAll"; by: string; ts: number }
  /** I started (on) or stopped presenting my screen. Only one presenter at a time: the newest wins. */
  | { t: "present"; on: boolean; ts: number }
  | { t: "wb"; add?: Stroke; undo?: string; clear?: number }
  | { t: "wbsnap"; strokes: Stroke[]; clearedAt: number; removed: string[] };

/** Timers cross the wire as "ms left" so clock differences between devices do not matter. */
interface WireTimer { phase: "focus" | "break"; running: boolean; leftMs: number; ts: number }

const toWire = (s: TimerState): WireTimer => ({ phase: s.phase, running: s.running, leftMs: timeLeft(s), ts: s.ts });
const fromWire = (w: WireTimer): TimerState => ({ phase: w.phase, running: w.running, remainingMs: w.leftMs, endsAt: w.running ? Date.now() + w.leftMs : 0, ts: w.ts });
export const timeLeft = (s: TimerState) => Math.max(0, s.running ? s.endsAt - Date.now() : s.remainingMs);
export const freshTimer = (phase: "focus" | "break" = "focus", ts = 0): TimerState => ({ phase, running: false, remainingMs: (phase === "focus" ? FOCUS_MIN : BREAK_MIN) * 60_000, endsAt: 0, ts });

export interface PeerView { id: string; name: string; status: "connecting" | "connected" | "failed"; stream?: MediaStream; /** sending live video now */ video: boolean; /** direct, or relayed through TURN */ path?: "p2p" | "turn" }

export type VideoKind = "camera" | "screen";
/** Mesh rooms send one copy per participant, so video stays light. */
const VIDEO_BITRATE: Record<VideoKind, number> = { camera: 350_000, screen: 700_000 };

function capBitrate(sender: RTCRtpSender, kind: VideoKind) {
  const p = sender.getParameters();
  if (!p.encodings?.length) return false;
  p.encodings[0].maxBitrate = VIDEO_BITRATE[kind];
  void sender.setParameters(p).catch(() => {});
  return true;
}

/** Kind of the selected ICE candidate pair: relay means the media goes through the TURN server. */
export function pathFromStats(stats: RTCStatsReport): "p2p" | "turn" | undefined {
  let pairId: string | undefined;
  stats.forEach((r) => { if (r.type === "transport" && r.selectedCandidatePairId) pairId = r.selectedCandidatePairId; });
  let pair: { localCandidateId?: string; remoteCandidateId?: string } | undefined;
  stats.forEach((r) => { if (r.type === "candidate-pair" && (r.id === pairId || (!pairId && r.state === "succeeded" && r.nominated))) pair = r; });
  if (!pair) return undefined;
  let relay = false;
  stats.forEach((r) => { if ((r.id === pair!.localCandidateId || r.id === pair!.remoteCandidateId) && r.candidateType === "relay") relay = true; });
  return relay ? "turn" : "p2p";
}

/**
 * Checks a TURN server from this browser: gathers candidates with relay-only policy and reports
 * whether a relay candidate came back before the timeout. Nothing is sent to any other participant.
 */
export async function testTurn(turn: { urls: string; username: string; credential: string }, timeoutMs = 8000): Promise<{ ok: boolean; ms: number; error?: string }> {
  const t0 = performance.now();
  let pc: RTCPeerConnection | undefined;
  try {
    pc = new RTCPeerConnection({ iceServers: [{ urls: turn.urls.split(/[\s,]+/).filter(Boolean), username: turn.username, credential: turn.credential }], iceTransportPolicy: "relay" });
    pc.createDataChannel("turn-test");
    const got = new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), timeoutMs);
      pc!.onicecandidate = ({ candidate }) => {
        if (candidate && / typ relay /.test(candidate.candidate)) { clearTimeout(timer); resolve(true); }
        if (!candidate) { clearTimeout(timer); resolve(false); }
      };
    });
    await pc.setLocalDescription(await pc.createOffer());
    const ok = await got;
    return { ok, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    return { ok: false, ms: Math.round(performance.now() - t0), error: e instanceof Error ? e.name : String(e) };
  } finally { pc?.close(); }
}

async function iceServers(): Promise<RTCIceServer[]> {
  const servers: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];
  // A TURN relay helps on networks that block direct connections; its password lives in the encrypted vault.
  let turn: { urls: string; username: string; credential: string } | null = null;
  try { turn = JSON.parse((await vault.get("turn")) ?? "null"); } catch { turn = null; }
  if (turn?.urls) servers.push({ urls: turn.urls.split(/[\s,]+/).filter(Boolean), username: turn.username, credential: turn.credential });
  return servers;
}

class PeerConn {
  pc: RTCPeerConnection;
  dc?: RTCDataChannel;
  stream?: MediaStream;
  status: PeerView["status"] = "connecting";
  path: PeerView["path"];
  async readPath() { try { this.path = pathFromStats(await this.pc.getStats()); } catch { /* stats unsupported */ } }
  lastSeen = Date.now();
  private makingOffer = false;
  private ignoreOffer = false;
  private polite: boolean;

  constructor(private room: StudyRoom, public id: string, public name: string, ice: RTCIceServer[]) {
    this.polite = room.me.id > id; // perfect negotiation: one side yields on offer collisions
    this.pc = new RTCPeerConnection({ iceServers: ice });
    this.pc.onnegotiationneeded = async () => {
      try {
        this.makingOffer = true;
        await this.pc.setLocalDescription();
        await room.signal({ to: id, description: this.pc.localDescription!.toJSON() });
      } catch (e) { console.warn("negotiation", e); } finally { this.makingOffer = false; }
    };
    this.pc.onicecandidate = ({ candidate }) => { void room.signal({ to: id, candidate: candidate?.toJSON() ?? null }); };
    this.pc.onconnectionstatechange = () => {
      const s = this.pc.connectionState;
      this.status = s === "connected" ? "connected" : s === "failed" ? "failed" : this.status;
      if (s === "connected") { room.capVideo(this); void this.readPath().then(() => room.emit()); }
      if (s === "failed") this.pc.restartIce();
      // A short drop (Wi-Fi to mobile data, for example): give it a moment, then ask for new routes.
      if (s === "disconnected") setTimeout(() => { if (this.pc.connectionState === "disconnected") this.pc.restartIce(); }, 4000);
      room.emit();
    };
    this.pc.ontrack = ({ track, streams }) => {
      const s = streams[0] ?? this.stream ?? new MediaStream();
      if (!s.getTracks().includes(track)) s.addTrack(track);
      this.stream = s;
      s.onremovetrack = () => room.emit();
      track.onmute = track.onunmute = track.onended = () => room.emit();
      room.emit();
    };
    this.pc.ondatachannel = ({ channel }) => this.useChannel(channel);
    for (const track of room.outStream.getTracks()) this.pc.addTrack(track, room.outStream);
    if (!this.polite) this.useChannel(this.pc.createDataChannel("room"));
  }

  private useChannel(dc: RTCDataChannel) {
    this.dc = dc;
    dc.onopen = () => { this.room.greet(this); this.room.emit(); };
    dc.onmessage = (e) => { try { this.room.onData(this, JSON.parse(e.data)); } catch { /* ignore malformed */ } };
    dc.onclose = () => this.room.emit();
  }

  async onSignal(m: Extract<SignalMsg, { type: "signal" }>) {
    try {
      if (m.description) {
        const collision = m.description.type === "offer" && (this.makingOffer || this.pc.signalingState !== "stable");
        this.ignoreOffer = !this.polite && collision;
        if (this.ignoreOffer) return;
        await this.pc.setRemoteDescription(m.description);
        if (m.description.type === "offer") {
          await this.pc.setLocalDescription();
          await this.room.signal({ to: this.id, description: this.pc.localDescription!.toJSON() });
        }
      } else if (m.candidate !== undefined) {
        try { await this.pc.addIceCandidate(m.candidate ?? undefined); } catch (e) { if (!this.ignoreOffer) throw e; }
      }
    } catch (e) { console.warn("signal", e); }
  }

  close() { this.dc?.close(); this.pc.close(); }
}

export class StudyRoom {
  readonly me = { id: crypto.randomUUID(), name: "" };
  peers = new Map<string, PeerConn>();
  chat: ChatLine[] = [];
  notes: NotesState = { text: "", ts: 0, by: "" };
  /** Shared notes merged per line, so two people editing different lines do not overwrite each other. */
  doc: BlockDoc = emptyDoc();
  timer: TimerState = freshTimer();
  localStream?: MediaStream;
  /** Everything I send (microphone, camera or screen), as one stream so peers see one participant. */
  readonly outStream = new MediaStream();
  videoTrack?: MediaStreamTrack;
  videoKind?: VideoKind;
  muted = false;
  /** Hear the room at all (off until the user listens or joins voice). */
  listening = false;
  /** Peers I silenced for myself only. */
  mutedPeers = new Set<string>();
  /** Set when someone asked everyone to mute; the UI shows who, once. */
  mutedBy: { name: string; ts: number } | null = null;
  /** Who is presenting a screen now (me included), shown large to everyone. */
  presenter: { id: string; name: string; ts: number } | null = null;
  /** Set when someone else started presenting and my screen share stopped because of it. */
  screenTakenBy: string | null = null;
  board: Board = emptyBoard();
  private listeners = new Set<() => void>();
  private stop?: () => void;
  private tick?: ReturnType<typeof setInterval>;
  private ice: RTCIceServer[] = [];

  constructor(private transport: SignalTransport, name: string) { this.me.name = name; }

  async start() {
    this.ice = await iceServers();
    this.stop = this.transport.listen((m) => this.onSignal(m));
    await this.hello();
    this.tick = setInterval(() => { void this.hello(); this.prune(); }, HELLO_EVERY);
    addEventListener("online", this.onNetChange);
    (navigator as Navigator & { connection?: EventTarget }).connection?.addEventListener?.("change", this.onNetChange);
  }

  /** The device changed networks: ask every connection for fresh routes. */
  private onNetChange = () => { for (const p of this.peers.values()) { try { p.pc.restartIce(); } catch { /* closed */ } } };

  /** First message on a new data channel: what a late joiner needs to catch up. */
  greet(p: PeerConn) {
    this.sendTo(p, { t: "state", notes: this.notes, timer: toWire(this.timer), doc: this.doc });
    if (this.presenter?.id === this.me.id) this.sendTo(p, { t: "present", on: true, ts: this.presenter.ts });
    if (this.board.strokes.length || this.board.clearedAt) {
      // In parts, so no single message gets too big for a data channel.
      const { strokes, clearedAt, removed } = this.board;
      for (let i = 0; i < Math.max(1, strokes.length); i += 60) this.sendTo(p, { t: "wbsnap", strokes: strokes.slice(i, i + 60), clearedAt, removed: i ? [] : removed });
    }
  }

  async leave() {
    clearInterval(this.tick);
    removeEventListener("online", this.onNetChange);
    (navigator as Navigator & { connection?: EventTarget }).connection?.removeEventListener?.("change", this.onNetChange);
    if (this.presenter?.id === this.me.id) this.broadcast({ t: "present", on: false, ts: Date.now() });
    await this.transport.send({ type: "bye", from: this.me.id, ts: Date.now() }).catch(() => {});
    this.stop?.();
    for (const p of this.peers.values()) p.close();
    this.peers.clear();
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.localStream = undefined;
    this.videoTrack?.stop();
    this.videoTrack = undefined;
    this.emit();
  }

  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  emit() { for (const fn of this.listeners) fn(); }

  view(): PeerView[] {
    return [...this.peers.values()].map((p) => ({
      id: p.id, name: p.name, status: p.status, stream: p.stream, path: p.path,
      video: !!p.stream?.getVideoTracks().some((t) => t.readyState === "live" && !t.muted),
    }));
  }

  private hello() { return this.transport.send({ type: "hello", from: this.me.id, name: this.me.name, ts: Date.now() }).catch(() => {}); }

  signal(part: { to: string; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit | null }) {
    return this.transport.send({ type: "signal", from: this.me.id, name: this.me.name, ts: Date.now(), ...part });
  }

  private peer(id: string, name: string) {
    let p = this.peers.get(id);
    if (!p) {
      p = new PeerConn(this, id, name.slice(0, 60) || "?", this.ice);
      this.peers.set(id, p);
      void this.hello(); // let the newcomer see us without waiting for the next round
      this.emit();
    }
    p.lastSeen = Date.now();
    return p;
  }

  private onSignal(m: SignalMsg) {
    if (!m || m.from === this.me.id || Date.now() - m.ts > MAX_AGE) return;
    if (m.type === "hello") this.peer(m.from, m.name);
    else if (m.type === "bye") this.drop(m.from);
    else if (m.type === "signal" && m.to === this.me.id) void this.peer(m.from, m.name).onSignal(m);
  }

  private drop(id: string) {
    if (this.presenter?.id === id) this.presenter = null;
    this.peers.get(id)?.close();
    if (this.peers.delete(id)) this.emit();
  }

  private prune() {
    const now = Date.now();
    for (const p of this.peers.values()) {
      const open = p.dc?.readyState === "open";
      if (!open && now - p.lastSeen > PEER_TIMEOUT) this.drop(p.id);
      if (p.pc.connectionState === "closed") this.drop(p.id);
    }
  }

  sendTo(p: PeerConn, msg: DataMsg) { if (p.dc?.readyState === "open") p.dc.send(JSON.stringify(msg)); }
  private broadcast(msg: DataMsg) { for (const p of this.peers.values()) this.sendTo(p, msg); }

  onData(p: PeerConn, m: DataMsg) {
    p.lastSeen = Date.now();
    if (m.t === "chat" && typeof m.text === "string") {
      if (!this.chat.some((c) => c.id === m.id)) this.chat = [...this.chat, { id: m.id, from: p.id, name: p.name, text: m.text.slice(0, 2000), ts: m.ts, mine: false }].slice(-300);
    } else if (m.t === "notes" || m.t === "state") {
      const incoming = m.doc ? sanitizeDoc(m.doc) : null;
      if (incoming) {
        this.doc = merge(this.doc, incoming);
        const by = m.notes?.ts > this.notes.ts && typeof m.notes.by === "string" ? m.notes.by.slice(0, 60) : this.notes.by;
        this.notes = { text: toText(this.doc), ts: Math.max(this.notes.ts, m.notes?.ts ?? 0), by };
      } else if (m.notes && typeof m.notes.text === "string" && m.notes.ts > this.notes.ts) {
        // A peer on an older version sends whole text: take it as that peer's edit.
        this.doc = edit(this.doc, m.notes.text.slice(0, 100_000), p.id);
        this.notes = { text: toText(this.doc), ts: m.notes.ts, by: String(m.notes.by ?? "").slice(0, 60) };
      }
      if (m.t === "state" && m.timer && m.timer.ts > this.timer.ts) this.timer = fromWire(m.timer);
    } else if (m.t === "timer" && m.timer && m.timer.ts > this.timer.ts) {
      this.timer = fromWire(m.timer);
    } else if (m.t === "muteAll") {
      // A request, not an order: we mute our own microphone, and the user can unmute.
      if (this.localStream && !this.muted) {
        this.muted = true;
        this.localStream.getAudioTracks().forEach((tr) => (tr.enabled = false));
      }
      this.mutedBy = { name: p.name, ts: Date.now() };
    } else if (m.t === "present" && typeof m.ts === "number") {
      if (m.on && (!this.presenter || m.ts > this.presenter.ts)) {
        if (this.presenter?.id === this.me.id && this.videoKind === "screen") { this.stopVideo(false); this.screenTakenBy = p.name; }
        this.presenter = { id: p.id, name: p.name, ts: m.ts };
      } else if (!m.on && this.presenter?.id === p.id) this.presenter = null;
    } else if (m.t === "wb") {
      if (m.add) { const st = cleanStroke(m.add); if (st) this.board = addStroke(this.board, st); }
      if (typeof m.undo === "string") this.board = removeStroke(this.board, m.undo);
      if (typeof m.clear === "number") this.board = clearBoard(this.board, m.clear);
    } else if (m.t === "wbsnap") {
      this.board = mergeBoard(this.board, m);
    }
    this.emit();
  }

  // ---------- whiteboard ----------
  draw(s: Stroke) { this.board = addStroke(this.board, s); this.broadcast({ t: "wb", add: s }); this.emit(); }
  undoStroke(id: string) { this.board = removeStroke(this.board, id); this.broadcast({ t: "wb", undo: id }); this.emit(); }
  clearDrawing() { const ts = Date.now(); this.board = clearBoard(this.board, ts); this.broadcast({ t: "wb", clear: ts }); this.emit(); }

  sendChat(text: string) {
    const line = { id: crypto.randomUUID(), text: text.slice(0, 2000), ts: Date.now() };
    this.chat = [...this.chat, { ...line, from: this.me.id, name: this.me.name, mine: true }].slice(-300);
    this.broadcast({ t: "chat", name: this.me.name, ...line });
    this.emit();
  }

  /**
   * `base` is the notes state when the user started typing. The edit is worked out against it and then merged,
   * so lines that arrived from others meanwhile are kept instead of being read as "deleted by me".
   */
  setNotes(text: string, base: BlockDoc = this.doc) {
    const mine = edit({ ...base, clock: Math.max(base.clock, this.doc.clock) }, text.slice(0, 100_000), this.me.id);
    this.doc = merge(this.doc, mine);
    this.notes = { text: toText(this.doc), ts: Date.now(), by: this.me.name };
    this.broadcast({ t: "notes", notes: this.notes, doc: this.doc });
    this.emit();
  }

  setTimer(next: Omit<TimerState, "ts">) {
    this.timer = { ...next, ts: Date.now() };
    this.broadcast({ t: "timer", timer: toWire(this.timer) });
    this.emit();
  }

  /** Each device flips focus/break on its own when time runs out; all reach the same state. */
  advanceTimerIfDone(): boolean {
    if (!this.timer.running || timeLeft(this.timer) > 0) return false;
    const next = freshTimer(this.timer.phase === "focus" ? "break" : "focus", this.timer.ts);
    this.timer = { ...next, running: true, endsAt: Date.now() + next.remainingMs };
    this.emit();
    return true;
  }

  async joinVoice() {
    if (this.localStream) return;
    this.localStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    for (const t of this.localStream.getTracks()) {
      this.outStream.addTrack(t);
      for (const p of this.peers.values()) p.pc.addTrack(t, this.outStream);
    }
    this.muted = false;
    this.listening = true; // joining the call means hearing it
    this.emit();
  }

  leaveVoice() {
    if (!this.localStream) return;
    for (const t of this.localStream.getTracks()) {
      for (const p of this.peers.values()) for (const s of p.pc.getSenders()) if (s.track === t) p.pc.removeTrack(s);
      this.outStream.removeTrack(t);
      t.stop();
    }
    this.localStream = undefined;
    this.emit();
  }

  /** Turn on the camera, or switch from screen sharing to it. */
  async startCamera() {
    const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 15, max: 24 }, facingMode: "user" } });
    this.setVideo(s.getVideoTracks()[0], "camera");
  }

  /** Share a screen or window (computers only). Stopping from the browser's own bar ends it too. */
  async startScreen() {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { max: 10 } }, audio: false });
    const track = s.getVideoTracks()[0];
    track.contentHint = "detail";
    track.onended = () => { if (this.videoTrack === track) this.stopVideo(); };
    this.setVideo(track, "screen");
    this.screenTakenBy = null;
    this.presenter = { id: this.me.id, name: this.me.name, ts: Date.now() };
    this.broadcast({ t: "present", on: true, ts: this.presenter.ts });
    this.emit();
  }

  private setVideo(track: MediaStreamTrack, kind: VideoKind) {
    const old = this.videoTrack;
    this.videoTrack = track;
    this.videoKind = kind;
    if (old) {
      // Swap in place: no renegotiation, peers keep the same video slot.
      for (const p of this.peers.values()) for (const s of p.pc.getSenders()) if (s.track === old) { void s.replaceTrack(track); capBitrate(s, kind); }
      this.outStream.removeTrack(old);
      this.outStream.addTrack(track);
      old.onended = null;
      old.stop();
    } else {
      this.outStream.addTrack(track);
      for (const p of this.peers.values()) p.pc.addTrack(track, this.outStream);
      setTimeout(() => { for (const p of this.peers.values()) this.capVideo(p); }, 1500);
    }
    this.emit();
  }

  /** `announce` false when another presenter took over (they already told everyone). */
  stopVideo(announce = true) {
    const t = this.videoTrack;
    if (!t) return;
    if (this.videoKind === "screen" && this.presenter?.id === this.me.id) {
      if (announce) this.broadcast({ t: "present", on: false, ts: Date.now() });
      this.presenter = null;
    }
    for (const p of this.peers.values()) for (const s of p.pc.getSenders()) if (s.track === t) p.pc.removeTrack(s);
    this.outStream.removeTrack(t);
    t.onended = null;
    t.stop();
    this.videoTrack = undefined;
    this.videoKind = undefined;
    this.emit();
  }

  capVideo(p: PeerConn) {
    if (!this.videoTrack || !this.videoKind) return;
    for (const s of p.pc.getSenders()) if (s.track === this.videoTrack) capBitrate(s, this.videoKind);
  }

  /** Hear or silence the whole room, for me only. */
  toggleListening() { this.listening = !this.listening; this.emit(); }

  /** Silence one participant, for me only. */
  togglePeerMute(id: string) {
    if (this.mutedPeers.has(id)) this.mutedPeers.delete(id); else this.mutedPeers.add(id);
    this.emit();
  }

  /** Ask everyone to mute their microphone (each device mutes itself; they can unmute). */
  muteEveryone() { this.broadcast({ t: "muteAll", by: this.me.name, ts: Date.now() }); }

  toggleMute() {
    this.muted = !this.muted;
    this.localStream?.getAudioTracks().forEach((t) => (t.enabled = !this.muted));
    this.emit();
  }
}
