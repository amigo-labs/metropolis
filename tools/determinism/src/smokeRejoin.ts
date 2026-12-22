// The smoke test's check of docs/specs/online-rejoin.md on the BUILT client: a
// reload in the middle of a relay match is back in it, on the slot it had and
// on the tick the match had reached. The relay's own RoomLogic answers the
// page's socket, and the second player is a script that presses nothing. Run by
// clientSmoke.ts.

import { RoomLogic } from "@metropolis/server/room";
import {
  DEFAULT_DIFFICULTIES,
  DEFAULT_LOADOUTS,
  decodeMessage,
  encodeMessage,
  LOBBY_P2_READY,
  MSG_DESYNC,
  MSG_FRAME,
  MSG_HELLO,
  MSG_INPUT,
  MSG_LOBBY,
  MSG_REJOIN,
  MSG_START,
  type NetMessage,
  ONLINE_INPUT_DELAY_TICKS,
  PROTOCOL_VERSION,
  SIM_VERSION,
} from "@metropolis/sim";
import type { Browser, WebSocketRoute } from "playwright-core";

const BOT = "bot";
/** Ticks the match reaches before the reload: far more than one catch-up frame. */
const PLAYED_TICKS = 90;

/** One room, its sockets, and the second player. */
class Relay {
  readonly room = new RoomLogic();
  /** What the page's clients opened with, in order: HELLO or REJOIN. */
  readonly openings: number[] = [];
  /** The old socket is still up as far as the relay knows. */
  holdSlot = false;
  desynced = false;
  private readonly sockets = new Map<string, WebSocketRoute>();
  private seq = 0;

  open(ws: WebSocketRoute): void {
    const id = `page${this.seq++}`;
    this.sockets.set(id, ws);
    ws.onMessage((data) => {
      if (typeof data === "string") return;
      const msg = decodeMessage(new Uint8Array(data));
      if (msg.type === MSG_HELLO || msg.type === MSG_REJOIN) this.openings.push(msg.type);
      this.handle(id, msg);
      // The page hosts: the second player comes in after it, ready.
      if (msg.type === MSG_HELLO && this.openings.length === 1) this.joinBot(msg.config.seed);
    });
    ws.onClose(() => {
      this.sockets.delete(id);
      if (!this.holdSlot) this.route(this.room.handleDisconnect(id));
    });
  }

  /** The relay notices, late, that the first page's socket is dead. */
  releaseSlot(): void {
    this.holdSlot = false;
    this.route(this.room.handleDisconnect("page0"));
  }

  private joinBot(seed: number): void {
    this.handle(BOT, {
      type: MSG_HELLO,
      protocol: PROTOCOL_VERSION,
      config: {
        simVersion: SIM_VERSION,
        seed,
        mapId: "urban-jungle",
        wardenPlayer: -1,
        wardenDifficulty: 0,
        difficulties: DEFAULT_DIFFICULTIES,
        loadouts: DEFAULT_LOADOUTS,
        extraWeapons: 0,
      },
    });
    this.handle(BOT, { type: MSG_LOBBY, lobby: { id: LOBBY_P2_READY, ready: true } });
  }

  private handle(id: string, msg: NetMessage): void {
    this.route(this.room.handleMessage(id, msg));
  }

  private route(out: ReturnType<RoomLogic["handleMessage"]>): void {
    for (const o of out) {
      if (o.msg.type === MSG_DESYNC) this.desynced = true;
      const bytes = Buffer.from(encodeMessage(o.msg));
      for (const [id, ws] of this.sockets) if (o.connId === null || o.connId === id) ws.send(bytes);
      if (o.connId === null || o.connId === BOT) this.play(o.msg);
    }
  }

  /** The second player: its input for a tick, a few ticks ahead of the last frame. */
  private play(msg: NetMessage): void {
    const press = (tick: number): void =>
      this.handle(BOT, { type: MSG_INPUT, tick, input: { buttons: 0 } });
    if (msg.type === MSG_START) for (let t = 0; t <= ONLINE_INPUT_DELAY_TICKS; t++) press(t);
    else if (msg.type === MSG_FRAME) press(msg.tick + ONLINE_INPUT_DELAY_TICKS + 1);
  }
}

async function until(done: () => boolean, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (!done() && Date.now() < deadline) await Bun.sleep(100);
  return done();
}

export async function checkRejoin(
  browser: Browser,
  base: string,
  failures: string[],
): Promise<void> {
  const context = await browser.newContext({
    viewport: { width: 640, height: 480 },
    serviceWorkers: "block",
  });
  const relay = new Relay();
  try {
    const page = await context.newPage();
    page.on("pageerror", (e) => failures.push(`rejoin: ${e.message}`));
    await page.routeWebSocket("**/room/SMOKE", (ws) => relay.open(ws));
    await page.goto(`${base}/?online=SMOKE`);
    if (!(await until(() => relay.room.sequencedTicks >= PLAYED_TICKS, 180_000))) {
      failures.push(`rejoin: the match reached tick ${relay.room.sequencedTicks} only`);
      return;
    }
    // The relay does not know yet that the old socket is gone: the slot is
    // refused, then a fresh join, and the client asks again.
    relay.holdSlot = true;
    await page.reload();
    const refused = await until(() => relay.openings.length >= 3, 90_000);
    const left = relay.room.sequencedTicks;
    relay.releaseSlot();
    const on = await until(() => relay.room.sequencedTicks >= left + 60, 120_000);
    const asked = relay.openings.map((o) => (o === MSG_REJOIN ? "rejoin" : "hello"));
    if (!refused || !on) {
      failures.push(`rejoin: tick ${relay.room.sequencedTicks} from ${left} after [${asked}]`);
    } else if (asked.slice(0, 3).join() !== "hello,rejoin,hello" || asked.at(-1) !== "rejoin") {
      failures.push(`rejoin: the client asked [${asked}]`);
    } else if (relay.desynced) {
      failures.push("rejoin: the match desynced");
    } else {
      console.log(`rejoin: a reload at tick ${left} is back in the match`);
    }
  } finally {
    await context.close();
  }
}
