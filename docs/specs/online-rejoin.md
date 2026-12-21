---
status: implemented
created: 2026-12-21
size: M
design: [netcode.spec.md §8 (reconnect), hosting.spec.md §1 (the relay as fallback, zero cost), ui.md §5 (deep links)]
packages: [client, server]
sim-hashes: unchanged
---

# Rejoining a relay match, and rooms that end

## Context

A match over the relay (`?online=<CODE>`) that loses its connection tells the
player "reload to rejoin room". The reload does not rejoin: the client says
HELLO like a newcomer and the running room answers "room is full". The rejoin
message, the relay's replay of the confirmed ticks and the lockstep's half of
it exist since Phase 6; nothing in the client asks for them.

The relay also never forgets: a room that has held a match refuses every later
HELLO for good, one that was left in its lobby can hold an old version's config
against new players, and each confirmed tick is a storage write of its own, 30
a second, against a free tier that counts rows written per day.

Terms used below:

- **room** — the relay's state for one 5-character code.
- **seated** — holding one of the room's two slots.
- **match** — a room after the host's BEGIN; before it, the room is a **lobby**.
- **confirmed tick** — one for which the relay has both players' inputs; a
  **waiting input** is one whose tick is not confirmed yet.
- **sleep** — the relay object leaving memory while its sockets stay open.
- **rejoin record** — what this browser tab remembers of the relay match it is
  in: the code, the slot and the agreed config.

## Scope

### In scope

- Reloading the page of a relay match rejoins it.
- What the relay stores, how often, and when it forgets.

### Out of scope

- Rejoining a peer-to-peer match — because no third party holds its inputs;
  the lobby that brokered it is closed (hosting.spec.md §5).
- Reconnecting without a reload — because the message on the screen promises
  the reload, and one path is enough for a fallback transport.
- Proof that whoever rejoins is who left — because the wire protocol has no
  such secret and stays as it is; the code is the invitation, as before.
- Counting relay matches in the budget gatekeeper — because it is an estimate
  per brokered session and the relay is entered by a deep link only.

## Acceptance criteria

- [x] AC-01 (event): When a relay match starts, then the client keeps a rejoin
      record for the tab; when the match has a winner or ends in a
      desync, then it drops it.
- [x] AC-02 (event): When a relay link is opened in a tab that holds a rejoin
      record of that code and this sim version, then the client asks for its
      slot back and, once welcomed, is in the match without a lobby.
- [x] AC-03 (error): If the relay does not give the slot back, then the client
      joins the code afresh; if that is refused because the match is on (its
      old connection still holds the slot), then it asks for the slot again
      every 2 seconds, at most 30 times, and then shows the original's refusal,
      "Connection Denied!".
- [x] AC-04 (event): When a rejoined client is more than 15 confirmed ticks
      behind, then it simulates them faster than real time and without their
      sounds and effects, and reaches the state the other player holds.
- [x] AC-05 (always): The relay writes a running match to storage at most once
      every 2 seconds, and once more when the last player leaves.
- [x] AC-06 (event): When the relay wakes from a sleep, then it holds every
      confirmed tick and every waiting input from before it.
- [x] AC-07 (event): When the last seated player leaves a lobby, then the
      relay forgets the room at once; when the last seated player leaves a
      match, then it forgets it after 10 minutes, unless somebody is seated
      again by then.
- [x] AC-08 (event): When a HELLO reaches a room the relay has forgotten, or
      one stored in the layout from before this spec, then it opens a fresh
      lobby.
- [x] AC-09 (error): If an input lies more than 300 ticks past the next tick
      to confirm, or arrives before the match has begun, then the relay refuses it as a protocol error and does not keep it.

## Edge cases

| Scenario | Expected behavior |
| -------- | ----------------- |
| Both come back after the match was forgotten | The first opens a fresh lobby, the second is refused its old slot and joins that lobby |
| Both players reload | Each rejoins its slot; both simulate what the relay holds and go on from there |
| The relay crashes between two writes | Both sockets drop; whoever rejoins continues from the last written tick |
| The match is over and forgotten, the tab reopens the link | The record is gone (or refused): a fresh lobby |
| The record is from an older version of the game | Ignored, a fresh join |
| The player quits to the menu while the client is asking for its slot | It stops asking |
| The tab's storage is blocked | The match plays; a reload joins afresh, as before |
| The link is opened in another tab or browser | No record: "Connection Denied!" while the match is on, as before |

## Assumptions

| Assumption | Reason | Risk |
| ---------- | ------ | ---- |
| 10 minutes are enough to come back | A reload takes seconds; the other player will not wait longer | Low |
| A pending timer keeps the relay object from sleeping | Cloudflare's documented condition for hibernation | Low: a sleep would lose at most 2 seconds |

## Open questions

<!-- One bullet per open question; empty means: everything settled, spec-build may start -->

## Summary

> Completed: 2026-12-21

- A tab remembers the relay match it is in (`net/relayRejoin.ts`); a reload of
  `?online=<CODE>` asks for its slot back, retries while the old connection
  holds it, and otherwise joins afresh.
- A rejoined client replays the ticks it missed faster than real time, without
  their sounds and effects.
- The relay (`roomDo.ts`) writes a running match every 2 seconds instead of
  every tick, and keeps the waiting inputs across a sleep.
- A room ends: an emptied lobby at once, a match both players left after 10
  minutes; its code then opens a fresh lobby.
- The relay refuses a rejoin into a lobby, and inputs before the match begins
  or more than 300 ticks ahead.

## Evidence

| AC    | Test | Status | Commit |
| ----- | ---- | ------ | ------ |
| AC-01 | `relayRejoin.test.ts` "AC-01: is kept per code, read back whole, and dropped", "AC-01: a match keeps its record until it is won or desyncs", "AC-01: a fresh lobby drops an old record, a slot given back keeps it"; `bun run smoke` "rejoin:" (kept over a real reload) | verified | eef8ccd |
| AC-02 | `relayRejoin.test.ts` "AC-02: a record asks for its slot, no record joins", "AC-02: another sim version's, or a broken one, counts as none"; `room.test.ts` "AC-02: a lobby gives no slot back"; `netLockstep.test.ts` "reconnects a dropped client and fast-forwards it to the same state"; `bun run smoke` "rejoin:" | verified | eef8ccd |
| AC-03 | `relayRejoin.test.ts` "AC-03: a refused slot is tried as a fresh join, then again after 2 s, 30 times", "AC-03: a newcomer is refused at once, and so is another version", "AC-03: a refusal reads as the original's"; `netLockstep.test.ts` "AC-03: a slot of a forgotten match is not a place in the next lobby"; `bun run smoke` "rejoin:" (the slot is held at first) | verified | eef8ccd |
| AC-04 | `relayRejoin.test.ts` "AC-04: more than 15 ticks behind it simulates many a frame, within the budget", "AC-04: a client that keeps up is left to the frame loop", "AC-04: a replayed tick makes no sounds and effects, a lived one does"; `netLockstep.test.ts` "reconnects a dropped client and fast-forwards it to the same state" | verified | eef8ccd |
| AC-05 | `roomDo.test.ts` "AC-05: writes a running match by the timer, not by the tick", "AC-05: the timer itself writes, 2 seconds after an input" | verified | 81acd51 |
| AC-06 | `roomDo.test.ts` "AC-06: a wake finds every confirmed tick and every waiting input" | verified | 81acd51 |
| AC-07 | `roomDo.test.ts` "AC-07: an emptied lobby is forgotten at once", "AC-07, AC-08: a match both left is forgotten after ten minutes", "AC-07: somebody seated again keeps the match" | verified | 81acd51 |
| AC-08 | `roomDo.test.ts` "AC-07, AC-08: a match both left is forgotten after ten minutes", "AC-08: a room stored in the earlier layout opens afresh" | verified | 81acd51 |
| AC-09 | `roomDo.test.ts` "AC-09: an input far past the confirmed tick is refused and not kept"; `room.test.ts` "AC-09: a lobby takes no inputs" | verified | 81acd51 |

## Decisions

- 2026-12-21, owner: asked for the room clean-up, the batched writes and the
  rejoin together ("implement all points"); the numbers (2 s, 10 min, 30
  tries) are the build's.
- 2026-12-21, build: rooms stored in the earlier layout are dropped, not
  converted — no client could rejoin them.
- 2026-12-21, build: the browser check plays the relay with the real
  `RoomLogic` and a scripted second player, because `vite preview` has no
  Worker; the Durable Object is tested over stand-ins for the runtime.
- 2026-12-21, build, after the first acceptance: a lobby refuses a rejoin (it
  had let a player with an old record into a match that had not begun); the
  record's life and the silence of replayed ticks moved from `main.ts` into
  `relayRejoin.ts`, where they are tested; AC-03 names the text the client
  always showed for a refusal instead of promising a reason; AC-09 counts from
  the next tick to confirm.
