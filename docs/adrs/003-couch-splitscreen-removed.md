# ADR-003: Couch splitscreen removed; the multi-view renderer stays

## Status

Accepted (owner's decision, during Phase 8).

## Source

[`docs/plan-history.md`](../plan-history.md) "Phase 5 — Couch splitscreen
(REMOVED)", `AGENTS.md` (opening paragraph),
[`docs/specs/architecture.md`](../specs/architecture.md) §4.

## Context

Phase 5 shipped couch splitscreen and met its Definition of Done: two humans on
one machine with gamepads. During Phase 8 the owner decided to remove the mode.
The plan records the decision and what it removed, not a reason beyond it.

## Decision

The game is solo vs. AI and online 1v1. Removed: the couch menu entry, the
`?splitscreen` / `?players` deep links, the gamepad assignment lobby, the
`GamepadInput` device and rumble. Git history has them.

Kept, because the game still uses them:

- the 2-tick local input delay queue (online-feel parity in every mode);
- the multi-view `setScissor` / `setViewport` renderer (`render/playerView.ts`),
  for a post-v1 2v2;
- the shared camera-relative movement and aim mapping the keyboard path builds
  on.

## Consequences

- The front end answers its 2 PLAYER button with a message instead of a mode,
  and the controls screen still edits both players' tables as the original's
  controls file holds them, though only player 1 is driven.
- The splitscreen performance pass is moot.
- Bringing a local second player back is a new decision and a new ADR, not a
  revert.
