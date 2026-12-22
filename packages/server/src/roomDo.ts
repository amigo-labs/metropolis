/// <reference types="@cloudflare/workers-types" />
// The relay room's Durable Object (architecture.md §5, netcode.spec.md §8): a
// thin adapter over RoomLogic. It assigns a connection id per socket, decodes
// bytes, routes the Outgoing[] back to sockets, and keeps the match in storage
// for as long as somebody may come back to it.
//
// What is stored, and when (docs/specs/online-rejoin.md):
//   - "room": the config and whether the match has started;
//   - "c:<tick>": a chunk of confirmed ticks from that tick on, with the inputs
//     that were still waiting for the other slot's when it was written. The
//     relay confirms 30 ticks a second and storage is billed by the row, so a
//     timer writes what has come in every ROOM_FLUSH_MS. A pending timer also
//     keeps the object from hibernating, so a sleeping room has lost nothing;
//     a crash loses at most that long, for both players alike (it drops their
//     sockets, and each one that returns re-simulates what is stored).
// A lobby everybody has left is forgotten at once, a match after
// ROOM_REJOIN_TTL_MS, by the alarm: a room code is never used up.

import {
  decodeMessage,
  ERR_PROTOCOL,
  encodeMessage,
  type MatchConfig,
  MSG_ERROR,
  MSG_START,
  MSG_WELCOME,
  type NetMessage,
  type PlayerInput,
} from "@metropolis/sim";
import type { Env } from "./index";
import { type Outgoing, type PendingInputs, RoomLogic } from "./room";

/** How often a running match's new ticks are written to storage. */
export const ROOM_FLUSH_MS = 2_000;
/** How long a match both players have left can still be rejoined. */
export const ROOM_REJOIN_TTL_MS = 10 * 60_000;

const ROOM_KEY = "room";
const CHUNK_KEY = "c:";

/** Per-socket state that survives hibernation (kept tiny — see the API docs). */
interface Attachment {
  connId: string;
  slot: number;
}

interface StoredRoom {
  readonly config: MatchConfig;
  readonly started: boolean;
}

interface StoredChunk {
  readonly from: number;
  /** Each tick's buttons, by slot. */
  readonly frames: readonly (readonly number[])[];
  readonly pending: readonly PendingInputs[];
}

export class Room implements DurableObject {
  private readonly room = new RoomLogic();
  /** connId → live socket, rebuilt from attachments on wake. */
  private readonly conns = new Map<string, WebSocket>();
  private readonly ready: Promise<void>;
  /** Confirmed ticks already in storage. */
  private savedTicks = 0;
  /** An input has come in since the last write. */
  private dirty = false;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly ctx: DurableObjectState,
    _env: Env,
  ) {
    // Rebuild match state before handling any event after an eviction.
    this.ready = ctx.blockConcurrencyWhile(() => this.restore());
  }

  private async restore(): Promise<void> {
    const seats: Attachment[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (!att) continue;
      this.conns.set(att.connId, ws);
      if (att.slot >= 0) seats.push(att);
    }
    const stored = await this.ctx.storage.get<StoredRoom>(ROOM_KEY);
    if (!stored || (!stored.started && seats.length === 0)) {
      // Nothing to pick up: a fresh room, a lobby everybody left, or a room
      // from before "room" was the key (2026-12), which nobody can rejoin.
      await this.ctx.storage.deleteAll();
      return;
    }
    const chunks = [
      ...(await this.ctx.storage.list<StoredChunk>({ prefix: CHUNK_KEY })).values(),
    ].sort((a, b) => a.from - b.from);
    const frames: PlayerInput[][] = [];
    for (const c of chunks) {
      for (let i = 0; i < c.frames.length; i++) {
        frames[c.from + i] = c.frames[i].map((buttons) => ({ buttons }));
      }
    }
    this.room.hydrate(stored.config, stored.started, frames, chunks.at(-1)?.pending);
    this.savedTicks = this.room.sequencedTicks;
    for (const att of seats) this.room.reseat(att.connId, att.slot);
    if (this.room.isEmpty && (await this.ctx.storage.getAlarm()) === null) await this.expireLater();
  }

  async fetch(request: Request): Promise<Response> {
    await this.ready;
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("expected a WebSocket upgrade", { status: 426 });
    }
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    // Hibernatable accept: the runtime, not a held reference, keeps the socket.
    this.ctx.acceptWebSocket(server);
    const connId = crypto.randomUUID();
    server.serializeAttachment({ connId, slot: -1 } satisfies Attachment);
    this.conns.set(connId, server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, data: ArrayBuffer | string): Promise<void> {
    await this.ready;
    const att = ws.deserializeAttachment() as Attachment | null;
    if (!att) return;
    if (typeof data === "string") {
      this.sendTo(ws, { type: MSG_ERROR, code: ERR_PROTOCOL });
      return;
    }
    const bytes = new Uint8Array(data);
    let msg: NetMessage;
    try {
      msg = decodeMessage(bytes);
    } catch {
      // An old client's HELLO does not decode: refused as a version mismatch.
      await this.dispatch(this.room.handleUndecodable(att.connId, bytes), ws, att);
      return;
    }
    await this.dispatch(this.room.handleMessage(att.connId, msg), ws, att);
    if (this.room.isStarted) this.flushLater();
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.ready;
    const att = ws.deserializeAttachment() as Attachment | null;
    // An error is followed by a close: the second one finds nothing to do.
    if (!att || !this.conns.delete(att.connId)) return;
    await this.dispatch(this.room.handleDisconnect(att.connId), ws, att);
    if (!this.room.isEmpty || att.slot < 0) return;
    if (this.room.isStarted) {
      await this.flush();
      await this.expireLater();
    } else {
      await this.forget();
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    return this.webSocketClose(ws);
  }

  /** The rejoin window of a match both players left is over. */
  async alarm(): Promise<void> {
    await this.ready;
    if (this.room.isEmpty) await this.forget();
  }

  /** Routes RoomLogic output to sockets and stores what a wake needs. */
  private async dispatch(out: Outgoing[], self: WebSocket, att: Attachment): Promise<void> {
    for (const o of out) {
      // Record this socket's assigned slot so a post-hibernation restore can
      // re-seat it without a fresh handshake.
      if (o.msg.type === MSG_WELCOME && o.connId === att.connId && att.slot < 0) {
        att.slot = o.msg.slot;
        self.serializeAttachment({ connId: att.connId, slot: att.slot } satisfies Attachment);
      }
      if (o.connId === null) {
        for (const ws of this.conns.values()) this.sendTo(ws, o.msg);
      } else {
        const ws = this.conns.get(o.connId);
        if (ws) this.sendTo(ws, o.msg);
      }
    }
    if (out.some((o) => o.msg.type === MSG_WELCOME || o.msg.type === MSG_START)) {
      await this.seated();
    }
  }

  /** Somebody took a slot, or the match began: the room is in use, as it is now. */
  private async seated(): Promise<void> {
    const config = this.room.matchConfig;
    if (!config) return;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.put<StoredRoom>(ROOM_KEY, { config, started: this.room.isStarted });
  }

  private flushLater(): void {
    this.dirty = true;
    this.flushTimer ??= setTimeout(() => {
      this.ctx.waitUntil(this.flush());
    }, ROOM_FLUSH_MS);
  }

  /** Writes the ticks confirmed since the last write, and what still waits. */
  private async flush(): Promise<void> {
    this.stopTimer();
    if (!this.dirty) return;
    this.dirty = false;
    const from = this.savedTicks;
    const chunk: StoredChunk = {
      from,
      frames: this.room.confirmedFrom(from),
      pending: this.room.pendingInputs(),
    };
    this.savedTicks = from + chunk.frames.length;
    await this.ctx.storage.put(CHUNK_KEY + from, chunk);
  }

  private stopTimer(): void {
    if (this.flushTimer !== null) clearTimeout(this.flushTimer);
    this.flushTimer = null;
  }

  private async expireLater(): Promise<void> {
    await this.ctx.storage.setAlarm(Date.now() + ROOM_REJOIN_TTL_MS);
  }

  /** The code is free again. */
  private async forget(): Promise<void> {
    this.stopTimer();
    this.dirty = false;
    this.savedTicks = 0;
    this.room.reset();
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private sendTo(ws: WebSocket, msg: NetMessage): void {
    try {
      ws.send(encodeMessage(msg));
    } catch {
      // the socket died mid-send; its close event follows
    }
  }
}
