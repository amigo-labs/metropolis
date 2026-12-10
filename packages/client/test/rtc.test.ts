// connectP2p (net/rtc.ts) on a stand-in RTCPeerConnection: when the joiner's
// channels count as open. Chromium hands the joiner a channel that is already
// open and then fires its `open` event as well.

import { afterEach, describe, expect, test } from "bun:test";
import { connectP2p, type P2pChannels } from "../src/net/rtc";

class FakeChannel extends EventTarget {
  binaryType = "";
  readyState = "connecting";
  readonly sent: Uint8Array[] = [];
  constructor(readonly label: string) {
    super();
  }
  send(b: Uint8Array): void {
    this.sent.push(b);
  }
  close(): void {}
  /** Arrives at the joiner already open, the `open` event following. */
  arriveOpen(pc: FakePeer): void {
    this.readyState = "open";
    const e = new Event("datachannel") as Event & { channel: FakeChannel };
    e.channel = this;
    pc.dispatchEvent(e);
    this.dispatchEvent(new Event("open"));
  }
}

class FakePeer extends EventTarget {
  static last: FakePeer;
  connectionState = "new";
  constructor() {
    super();
    FakePeer.last = this;
  }
  createDataChannel(label: string): FakeChannel {
    return new FakeChannel(label);
  }
  close(): void {}
}

const real = (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection;
afterEach(() => {
  (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection = real;
});

describe("the joiner's channel pair", () => {
  test("is ready only when both channels are there, however often one says open", async () => {
    (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection = FakePeer;
    let got: P2pChannels | null = null;
    const pair = connectP2p("joiner", { send() {}, onSignal() {} }, [], false);
    void pair.then((c) => {
      got = c;
    });
    const pc = FakePeer.last;
    const control = new FakeChannel("control");
    control.arriveOpen(pc);
    await Promise.resolve();
    await Promise.resolve();
    // One channel, announced twice: not the pair yet.
    expect(got).toBeNull();
    const inputs = new FakeChannel("inputs");
    inputs.arriveOpen(pc);
    const channels = await pair;
    expect(channels.control).toBeTruthy();
    expect(channels.inputs).toBeTruthy();
    // A channel that arrived open sends at once; nothing waits in a buffer.
    channels.inputs.send(new Uint8Array([7]));
    expect(inputs.sent).toHaveLength(1);
  });
});
