// The lobby's half of opening a P2P match (net/p2pSession.ts), over stand-ins
// for the browser's socket and peer connection.

import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  DEFAULT_DIFFICULTIES,
  DEFAULT_LOADOUTS,
  LA_CANTINA_ID,
  type MatchConfig,
  SIM_VERSION,
} from "@metropolis/sim";
import { openP2pSession } from "../src/net/p2pSession";

const CONFIG: MatchConfig = {
  simVersion: SIM_VERSION,
  seed: 7,
  mapId: LA_CANTINA_ID,
  wardenPlayer: -1,
  wardenDifficulty: 0,
  difficulties: DEFAULT_DIFFICULTIES,
  loadouts: DEFAULT_LOADOUTS,
  extraWeapons: 0,
};

class FakeSocket extends EventTarget {
  static last: FakeSocket;
  readonly sent: string[] = [];
  closed = false;
  constructor(readonly url: string) {
    super();
    FakeSocket.last = this;
  }
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.closed = true;
  }
  say(msg: unknown): void {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(msg) }));
  }
}

class FakeChannel extends EventTarget {
  readyState = "connecting";
  binaryType = "";
  constructor(readonly label: string) {
    super();
  }
  close(): void {}
}

class FakePeer extends EventTarget {
  static last: FakePeer;
  connectionState = "new";
  closed = false;
  readonly channels: FakeChannel[] = [];
  readonly localDescription = { toJSON: () => ({ type: "offer", sdp: "" }) };
  constructor() {
    super();
    FakePeer.last = this;
  }
  close(): void {
    this.closed = true;
  }
  createDataChannel(label: string): FakeChannel {
    const channel = new FakeChannel(label);
    this.channels.push(channel);
    return channel;
  }
  async createOffer(): Promise<object> {
    return {};
  }
  async setLocalDescription(): Promise<void> {}
  /** The host's channel arrives, open, on the joiner's side. */
  arrive(label: string): void {
    const channel = new FakeChannel(label);
    channel.readyState = "open";
    this.dispatchEvent(Object.assign(new Event("datachannel"), { channel }));
  }
  become(state: string): void {
    this.connectionState = state;
    this.dispatchEvent(new Event("connectionstatechange"));
  }
}

const real = { WebSocket: globalThis.WebSocket, RTCPeerConnection: globalThis.RTCPeerConnection };
beforeEach(
  () => void Object.assign(globalThis, { WebSocket: FakeSocket, RTCPeerConnection: FakePeer }),
);
afterEach(() => void Object.assign(globalThis, real));

/** A joiner seated in the lobby, its channels not open yet. */
function joiner(): Promise<string> {
  const outcome = openP2pSession({
    url: "ws://lobby/lobby/ABCDE",
    role: "join",
    config: CONFIG,
  }).then(
    (s) => `slot ${s.slot}`,
    (e: Error) => `failed: ${e.message}`,
  );
  FakeSocket.last.say({ t: "joined", config: CONFIG });
  return outcome;
}

/** The host's channels opened first: the lobby is done and closes both sockets. */
function matched(): void {
  FakeSocket.last.say({ t: "closed", reason: "matched" });
  FakeSocket.last.dispatchEvent(new Event("close"));
}

/** A host whose lobby is open, nobody there yet. */
function host(abandon?: AbortSignal): Promise<string> {
  const outcome = openP2pSession({
    url: "ws://lobby/lobby/ABCDE",
    role: "host",
    config: CONFIG,
    abandon,
  }).then(
    (s) => `slot ${s.slot}`,
    (e: Error) => `failed: ${e.message}`,
  );
  FakeSocket.last.say({ t: "created", lobbyId: "ABCDE" });
  return outcome;
}

const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe("a P2P session's lobby", () => {
  it("takes the next joiner when one leaves while connecting", async () => {
    const outcome = host();
    FakeSocket.last.say({ t: "peerJoined" });
    await settle();
    const first = FakePeer.last;
    FakeSocket.last.say({ t: "peerLeft" });
    // What was still on its way to the one who left comes back as "no peer".
    FakeSocket.last.say({ t: "error", code: "noPeer" });
    FakeSocket.last.say({ t: "peerJoined" });
    await settle();
    expect(FakePeer.last).not.toBe(first);
    expect(first.closed).toBe(true);
    const offers = FakeSocket.last.sent.filter((m) => m.includes("offer"));
    expect(offers).toHaveLength(2);
    for (const c of FakePeer.last.channels) c.dispatchEvent(new Event("open"));
    expect(await outcome).toBe("slot 0");
  });

  it("is left when the player cancels", async () => {
    const abandon = new AbortController();
    const outcome = host(abandon.signal);
    abandon.abort();
    expect(FakeSocket.last.closed).toBe(true);
    expect(await outcome).toStartWith("failed");
  });

  it("is left with the half-built connection when the player cancels", async () => {
    const abandon = new AbortController();
    const outcome = host(abandon.signal);
    FakeSocket.last.say({ t: "peerJoined" });
    abandon.abort();
    expect(FakePeer.last.closed).toBe(true);
    expect(await outcome).toStartWith("failed");
  });

  it("may close as matched before this side's channels are open", async () => {
    const outcome = joiner();
    matched();
    FakePeer.last.arrive("control");
    FakePeer.last.arrive("inputs");
    expect(await outcome).toBe("slot 1");
    // The lobby is told by whoever is first; its closed socket gets nothing.
    expect(FakeSocket.last.sent).toEqual([]);
  });

  it("is told that the match started by the side that is ready first", async () => {
    const outcome = joiner();
    FakePeer.last.arrive("control");
    FakePeer.last.arrive("inputs");
    expect(await outcome).toBe("slot 1");
    expect(FakeSocket.last.sent).toEqual([JSON.stringify({ t: "matchStarted" })]);
  });

  it("closing as matched leaves a failing connection a failure", async () => {
    const outcome = joiner();
    matched();
    FakePeer.last.become("failed");
    expect(await outcome).toBe("failed: peer connection failed");
  });

  it("closing for any other cause while signaling is a failure", async () => {
    const outcome = joiner();
    FakeSocket.last.dispatchEvent(new Event("close"));
    expect(await outcome).toBe("failed: lobby connection lost");
  });
});
