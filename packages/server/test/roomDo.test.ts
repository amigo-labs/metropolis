// The relay room's Durable Object (roomDo.ts) over a stand-in for the Workers
// runtime: what it stores, what a wake finds again, and when a room ends
// (docs/specs/online-rejoin.md). A "sleep" is a new Room over the same storage
// and sockets.

import { describe, expect, it } from "bun:test";
import {
  DEFAULT_DIFFICULTIES,
  DEFAULT_LOADOUTS,
  decodeMessage,
  ERR_PROTOCOL,
  ERR_ROOM_FULL,
  encodeMessage,
  type MatchConfig,
  MSG_BEGIN,
  MSG_ERROR,
  MSG_FRAME,
  MSG_HELLO,
  MSG_INPUT,
  MSG_REJOIN,
  MSG_WELCOME,
  type NetMessage,
  PROTOCOL_VERSION,
  SIM_VERSION,
} from "@metropolis/sim";
import type { Env } from "../src/index";
import { MAX_INPUT_LEAD_TICKS } from "../src/room";
import { ROOM_FLUSH_MS, ROOM_REJOIN_TTL_MS, Room } from "../src/roomDo";

const CONFIG: MatchConfig = {
  simVersion: SIM_VERSION,
  seed: 7,
  mapId: "la-cantina",
  wardenPlayer: -1,
  wardenDifficulty: 0,
  difficulties: DEFAULT_DIFFICULTIES,
  loadouts: DEFAULT_LOADOUTS,
  extraWeapons: 0,
};

class FakeSocket {
  readonly got: NetMessage[] = [];
  private attachment: unknown;
  constructor(id: string) {
    this.attachment = { connId: id, slot: -1 };
  }
  serializeAttachment(v: unknown): void {
    this.attachment = structuredClone(v);
  }
  deserializeAttachment(): unknown {
    return structuredClone(this.attachment);
  }
  send(bytes: Uint8Array): void {
    this.got.push(decodeMessage(bytes));
  }
  /** The messages of one type, in order. */
  of<T extends NetMessage["type"]>(type: T): Extract<NetMessage, { type: T }>[] {
    return this.got.filter((m) => m.type === type) as Extract<NetMessage, { type: T }>[];
  }
}

class FakeRuntime {
  readonly kv = new Map<string, unknown>();
  puts = 0;
  alarmAt: number | null = null;
  sockets: FakeSocket[] = [];
  room!: Room;

  constructor() {
    this.wake();
  }

  /** A fresh object over what survives: storage, alarm and open sockets. */
  wake(): void {
    const storage = {
      get: async (k: string) => structuredClone(this.kv.get(k)),
      put: async (k: string, v: unknown) => {
        this.puts++;
        this.kv.set(k, structuredClone(v));
      },
      list: async ({ prefix }: { prefix: string }) =>
        new Map([...this.kv].filter(([k]) => k.startsWith(prefix)).sort()),
      deleteAll: async () => this.kv.clear(),
      getAlarm: async () => this.alarmAt,
      setAlarm: async (at: number) => {
        this.alarmAt = at;
      },
      deleteAlarm: async () => {
        this.alarmAt = null;
      },
    };
    const ctx = {
      storage,
      blockConcurrencyWhile: (fn: () => Promise<unknown>) => fn(),
      getWebSockets: () => this.sockets,
      waitUntil: () => {},
    };
    this.room = new Room(ctx as unknown as DurableObjectState, {} as Env);
  }

  /** Opens sockets; the object learns of them as it would on a wake. */
  connect(...ids: string[]): FakeSocket[] {
    const opened = ids.map((id) => new FakeSocket(id));
    this.sockets.push(...opened);
    this.wake();
    return opened;
  }

  async say(ws: FakeSocket, msg: NetMessage): Promise<void> {
    const bytes = encodeMessage(msg);
    await this.room.webSocketMessage(ws as unknown as WebSocket, bytes.slice().buffer);
  }

  async leave(ws: FakeSocket): Promise<void> {
    this.sockets = this.sockets.filter((s) => s !== ws);
    await this.room.webSocketClose(ws as unknown as WebSocket);
  }

  /** What the write timer does when it is due. */
  async flush(): Promise<void> {
    await (this.room as unknown as { flush(): Promise<void> }).flush();
  }
}

const hello = (config = CONFIG): NetMessage => ({
  type: MSG_HELLO,
  protocol: PROTOCOL_VERSION,
  config,
});
const rejoin = (slot: number): NetMessage => ({
  type: MSG_REJOIN,
  protocol: PROTOCOL_VERSION,
  simVersion: SIM_VERSION,
  slot,
  fromTick: 0,
});
const input = (tick: number, buttons: number): NetMessage => ({
  type: MSG_INPUT,
  tick,
  input: { buttons },
});

async function match(): Promise<{ rt: FakeRuntime; a: FakeSocket; b: FakeSocket }> {
  const rt = new FakeRuntime();
  const [a, b] = rt.connect("a", "b");
  await rt.say(a, hello());
  await rt.say(b, hello());
  await rt.say(a, { type: MSG_BEGIN, config: CONFIG });
  return { rt, a, b };
}

describe("Room storage", () => {
  it("AC-05: writes a running match by the timer, not by the tick", async () => {
    const { rt, a, b } = await match();
    const before = rt.puts;
    for (let t = 0; t < 60; t++) {
      await rt.say(a, input(t, 1));
      await rt.say(b, input(t, 2));
    }
    expect(rt.puts).toBe(before);
    await rt.flush();
    expect(rt.puts).toBe(before + 1);
    await rt.flush(); // nothing new
    expect(rt.puts).toBe(before + 1);
    expect(ROOM_FLUSH_MS).toBe(2_000);
    // The last one leaving writes what the timer had not.
    await rt.say(a, input(60, 1));
    await rt.say(b, input(60, 2));
    await rt.leave(a);
    expect(rt.puts).toBe(before + 1);
    await rt.leave(b);
    expect(rt.puts).toBe(before + 2);
  });

  it(
    "AC-05: the timer itself writes, 2 seconds after an input",
    async () => {
      const { rt, a, b } = await match();
      const before = rt.puts;
      await rt.say(a, input(0, 1));
      await rt.say(b, input(0, 2));
      await Bun.sleep(ROOM_FLUSH_MS + 200);
      expect(rt.puts).toBe(before + 1);
    },
    ROOM_FLUSH_MS + 3_000,
  );

  it("AC-06: a wake finds every confirmed tick and every waiting input", async () => {
    const { rt, a, b } = await match();
    for (let t = 0; t < 5; t++) {
      await rt.say(a, input(t, 10 + t));
      await rt.say(b, input(t, 20 + t));
      if (t === 2) await rt.flush(); // more than one chunk
    }
    for (let t = 5; t < 9; t++) await rt.say(a, input(t, 10 + t));
    await rt.leave(b);
    await rt.flush();
    rt.wake();

    const [b2] = rt.connect("b2");
    await rt.say(b2, rejoin(1));
    expect(b2.of(MSG_FRAME).map((f) => f.inputs.map((i) => i.buttons))).toEqual(
      [0, 1, 2, 3, 4].map((t) => [10 + t, 20 + t]),
    );
    // Slot 0 sent 5..8 once, before the sleep: slot 1 alone completes them.
    for (let t = 5; t < 9; t++) await rt.say(b2, input(t, 0));
    expect(a.of(MSG_FRAME).at(-1)).toMatchObject({ tick: 8, inputs: [{ buttons: 18 }, {}] });
  });
});

describe("Room lifetime", () => {
  it("AC-07: an emptied lobby is forgotten at once", async () => {
    const rt = new FakeRuntime();
    const [a] = rt.connect("a");
    await rt.say(a, hello());
    expect(rt.kv.size).toBe(1);
    await rt.leave(a);
    expect(rt.kv.size).toBe(0);
    // AC-08: the next HELLO, from a newer client even, opens it afresh.
    const [c] = rt.connect("c");
    const newer = { ...CONFIG, simVersion: SIM_VERSION + 1 };
    await rt.say(c, hello(newer));
    expect(c.of(MSG_WELCOME)[0]).toMatchObject({ slot: 0, config: newer });
  });

  it("AC-07, AC-08: a match both left is forgotten after ten minutes", async () => {
    const { rt, a, b } = await match();
    await rt.leave(a);
    expect(rt.alarmAt).toBe(null);
    const now = Date.now();
    await rt.leave(b);
    expect(ROOM_REJOIN_TTL_MS).toBe(600_000);
    expect(rt.alarmAt as unknown as number).toBeGreaterThanOrEqual(now + ROOM_REJOIN_TTL_MS);

    const [c] = rt.connect("c");
    await rt.say(c, hello());
    expect(c.of(MSG_ERROR)[0].code).toBe(ERR_ROOM_FULL);
    await rt.room.alarm();
    expect(rt.kv.size).toBe(0);
    await rt.say(c, hello());
    expect(c.of(MSG_WELCOME)[0]).toMatchObject({ slot: 0 });
  });

  it("AC-07: somebody seated again keeps the match", async () => {
    const { rt, a, b } = await match();
    await rt.leave(a);
    await rt.leave(b);
    const [a2] = rt.connect("a2");
    await rt.say(a2, rejoin(0));
    expect(a2.of(MSG_WELCOME)).toHaveLength(1);
    expect(rt.alarmAt).toBe(null);
    await rt.room.alarm(); // one that was already on its way
    expect(rt.kv.has("room")).toBe(true);
  });

  it("AC-08: a room stored in the earlier layout opens afresh", async () => {
    const rt = new FakeRuntime();
    rt.kv.set("config", CONFIG);
    rt.kv.set("started", 1);
    rt.kv.set("f:0", new ArrayBuffer(8));
    const [a] = rt.connect("a");
    await rt.say(a, hello());
    expect(a.of(MSG_WELCOME)[0]).toMatchObject({ slot: 0 });
    expect([...rt.kv.keys()]).toEqual(["room"]);
  });

  it("AC-09: an input far past the confirmed tick is refused and not kept", async () => {
    const { rt, a } = await match();
    await rt.say(a, input(MAX_INPUT_LEAD_TICKS, 1));
    expect(a.of(MSG_ERROR)).toEqual([]);
    await rt.say(a, input(MAX_INPUT_LEAD_TICKS + 1, 1));
    expect(a.of(MSG_ERROR)[0].code).toBe(ERR_PROTOCOL);
    await rt.flush();
    expect(rt.kv.get("c:0")).toMatchObject({ pending: [[[300, 1]], []] });
    expect(MAX_INPUT_LEAD_TICKS).toBe(300);
  });
});
