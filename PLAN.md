# PLAN.md — amigo-metropolis

Read `AGENTS.md` and all of `docs/specs/` first. Work strictly phase by phase;
each phase ends with its Definition of Done (DoD) verified and committed.
Balance numbers come from `packages/sim/src/balance.ts`, seeded from rules.md.

## Where things are

- **This file** — the open work and the backlog.
- [`docs/plan-history.md`](docs/plan-history.md) — Phases 0–14 verbatim: every
  task, DoD and note of the finished and the removed phases. A "PLAN.md Phase N"
  or "wave N" in a comment, a spec or a commit message points there.
- [`docs/specs/README.md`](docs/specs/README.md) — the spec index. New features
  and changed behaviour start as a feature spec there (`AGENTS.md`,
  "Spec-driven workflow"), not as a new phase here.
- [`docs/adrs/`](docs/adrs/README.md) — the decisions behind the phases.

## Status

Phases 0–13 are done or, where the history says so, removed: Phase 5 (couch
splitscreen, ADR-003) and Phase 11 (touch controls, taken out in Phase 14
wave 3, ADR-005). Phase 14 — the original, 100 % (the owner's rule of
2026-10-13, ADR-005) — has landed its eight waves except for the one box below.

## Open work

### Phase 14, wave 6 — Presentation

- [ ] The owner's side-by-side look against the original

It is the owner's (item 25 of
[`docs/plans/open-items-2026-10.md`](docs/plans/open-items-2026-10.md)).

### What still keeps Metropolis apart from the original

Ordered in [`docs/plans/fidelity-gaps-2026-10.md`](docs/plans/fidelity-gaps-2026-10.md)
(gameplay, presentation, what the executable cannot answer), collected after
[`docs/plans/open-items-2026-10.md`](docs/plans/open-items-2026-10.md) was
worked through; plus every "waits on RE" row of
[`docs/specs/fcop-fidelity.md`](docs/specs/fcop-fidelity.md). An item taken from
there becomes a feature spec first.

### Manual passes the history calls still open

Each is a human pass, noted under its phase's DoD in the history. They predate
Phase 14, which replaced much of what they were about; whether each still
applies is the owner's call, so they are listed, not judged.

- The human calibration pass on the Sky Captain's difficulty curve, "like the
  hover feel pass" (Phase 4; Phase 13 adds that d3/d5 do not resolve
  proving-ground within ten minutes and that the swapped-side Warden stalls
  there too)
- The two-network latency playtest of the relay on the live deploy (Phase 6)
- The live two-network TURN playtest of the P2P path (Phase 8)
- The feel-tuning of the SFX presets (Phase 7)
- The texture atlases and the runtime NearestFilter sampling path of the
  palette line item (Phase 7)
- The feel pass of the touch controls on real phone hardware (Phase 11's
  controls were removed in Phase 14; the on-screen controls of 2026-12-10,
  `input.spec.md` §5a, press the original's buttons)

## Backlog (post-v1, do not start)

More arenas · map editor · rollback netcode upgrade · 2v2 ·
Warden personalities · replay viewer UI ·
amigo-trommel soundtrack.
