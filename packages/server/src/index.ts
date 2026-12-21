/// <reference types="@cloudflare/workers-types" />
// Cloudflare Worker + Durable Object lockstep relay (architecture.md §5).
//
// The Worker routes `wss://…/room/<CODE>` to a DO named by the 5-char code; the
// DO (roomDo.ts) relays inputs between the (max 2) sockets in that room. THE
// SERVER NEVER SIMULATES — every decision lives in the pure, unit-tested
// RoomLogic.
//
// Hibernation (WebSocket Hibernation API): an idle room's DO may be evicted
// while its sockets live on. The Room keeps the match in DO storage (roomDo.ts)
// and rebuilds RoomLogic in the constructor, re-seating the surviving sockets
// from their attachments. That keeps reconnect fast-forward correct even across
// an eviction, and idle rooms cost nothing.
//
// `bun test` drives the Durable Objects over stand-ins for the Workers runtime;
// end-to-end validation on real Cloudflare (wrangler dev / deploy) is the open
// Phase 6 item, alongside the two-network playtest — see PLAN.md.

// Durable Object classes must be exported from the Worker entry module.
export { DirectoryDO } from "./directoryDo";
export { GatekeeperDO } from "./gatekeeperDo";
export { LobbyDO } from "./lobbyDo";
export { Room } from "./roomDo";

export interface Env {
  ROOM: DurableObjectNamespace;
  // Handshake layer for the P2P online path (hosting.spec.md): per-code lobby
  // signaling plus the directory and budget-gatekeeper singletons.
  LOBBY: DurableObjectNamespace;
  DIRECTORY: DurableObjectNamespace;
  GATEKEEPER: DurableObjectNamespace;
  // Static client assets (the Vite build). Configured in wrangler.toml so this
  // one Worker serves the game AND the relay from a single origin.
  ASSETS: Fetcher;
  // Cloudflare Realtime TURN key for issuing short-lived credentials
  // (hosting.spec.md §6). Optional: absent in dev, set via wrangler vars/secret.
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
}

const ROOM_CODE = /^[A-Z0-9]{5}$/;

/** Both singletons are addressed by a fixed name — one instance per deploy. */
function singleton(ns: DurableObjectNamespace, name: string): DurableObjectStub {
  return ns.get(ns.idFromName(name));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] === "room" && parts[1]) {
      const code = parts[1].toUpperCase();
      if (!ROOM_CODE.test(code)) return new Response("bad room code", { status: 400 });
      const stub = env.ROOM.get(env.ROOM.idFromName(code));
      return stub.fetch(request);
    }
    // P2P handshake layer (hosting.spec.md). Lobby codes share the room-code
    // alphabet; the namespaces stay distinct because the DO classes differ.
    if (parts[0] === "lobby" && parts[1]) {
      const code = parts[1].toUpperCase();
      if (!ROOM_CODE.test(code)) return new Response("bad lobby code", { status: 400 });
      return env.LOBBY.get(env.LOBBY.idFromName(code)).fetch(request);
    }
    if (parts[0] === "api") {
      // The two singletons also answer their internal POSTs (register,
      // unregister, reserve, reconcile) by path. Those come from the lobby DOs
      // over their bindings; from the internet only the two reads get through.
      const read = parts.length === 2 ? parts[1] : "";
      if (read !== "lobbies" && read !== "budget") {
        return new Response("unknown api route", { status: 404 });
      }
      if (request.method !== "GET") {
        return new Response("method not allowed", { status: 405, headers: { allow: "GET" } });
      }
      return read === "lobbies"
        ? singleton(env.DIRECTORY, "directory").fetch(request)
        : singleton(env.GATEKEEPER, "gatekeeper").fetch(request);
    }
    // Anything that isn't a relay route is the client app. run_worker_first pins
    // only "/room/*" to the Worker, so this is just a safety net for a codeless
    // relay path like "/room/": hand it to the asset layer, which SPA-falls-back
    // to the app shell. (A bare "/room" never reaches here — it doesn't match
    // "/room/*", so the asset layer serves it directly.)
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
