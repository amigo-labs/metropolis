# ADR-004: Online matches run peer-to-peer over TURN; the Durable Object relay is the fallback

## Status

Accepted and shipped (Phase 8). The live two-network TURN playtest is still an
open pass.

## Source

[`docs/specs/hosting.spec.md`](../specs/hosting.spec.md) (head and §1–2),
[`docs/specs/netcode.spec.md`](../specs/netcode.spec.md) §1,
[`docs/plan-history.md`](../plan-history.md) Phases 6 and 8, `wrangler.toml`.

## Context

Phase 6 shipped online 1v1 as deterministic lockstep through a Cloudflare
Durable Object WebSocket relay (`/room/<CODE>`): the relay sequences and
rebroadcasts inputs and never simulates. That puts a 30 Hz stream per match
through a Durable Object. The hosting spec then set the constraints for running
it for good: browser-only, strictly 1v1, permanently inside Cloudflare's free
tier — an exceeded budget must degrade to "sold out for today", never produce a
bill — and no player forced to leak their real IP to the opponent.

## Decision

The primary online path is peer-to-peer: match traffic flows over a WebRTC
DataChannel that is **relay-only** through Cloudflare TURN. Durable Objects
handle only the handshake — one `LobbyDO` per lobby (signalling, password
check), a `DirectoryDO` (public lobby list) and a `GatekeeperDO` (session
rationing: token bucket and a per-UTC-day counter). That is a handful of
requests per match instead of a stream.

The Phase 6 relay stays in the tree as the code-based fallback path: a room
joined by its 5-character code.

## Alternatives

- **The relay as the only path** — what Phase 6 shipped; it is the fallback
  now because of the per-match Durable Object traffic.
- **Direct peer-to-peer without relay-only ICE** — ruled out by the privacy
  constraint: host and server-reflexive candidates would put a player's real IP
  in the SDP and on the data path.

## Consequences

- This layer is pure transport. The sim is bit-identical whether a match runs
  over TURN or through the relay (ADR-001).
- TURN credentials are short-lived and issued per lobby once `TURN_KEY_ID` and
  `TURN_KEY_API_TOKEN` are configured; without them clients fall back to
  non-relay candidates, which is a development behaviour only.
- One Worker serves the client and both online paths from one origin, so the
  client's default relay and lobby URLs are same-origin.
- The front end's HOST GAME / JOIN GAME offered both transports as its
  "Connection type". Since 2026-12-10 the one ONLINE dialog opens the P2P
  lobby only; the relay's room stays reachable by `?online=`.
