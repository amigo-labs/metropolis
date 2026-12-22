# Spec index

Two kinds of spec live in this folder (`AGENTS.md`, "Spec-driven workflow"):

- **Design specs** say how the game is built and what its rules are. They carry
  a `Status:` line in their head and no acceptance criteria, and they are the
  source of truth: if code and spec disagree, raise it.
- **Feature specs** (`<name>.md` with front matter `status: todo | implemented`
  and `## Acceptance criteria`) say what one feature does and how that is
  proven. The `spec` skill writes them, `spec-build` implements them, and only
  `spec-check` sets `status: implemented`.

Decisions are in [`../adrs/`](../adrs/README.md). Open work and the backlog are
in [`../../PLAN.md`](../../PLAN.md); the finished phases in
[`../plan-history.md`](../plan-history.md).

## Design specs

| Spec | Owns | Status |
| ---- | ---- | ------ |
| [architecture.md](architecture.md) | The sim / client / server split, the snapshot interface, the tick | v1 |
| [rules.md](rules.md) | The game's rules and the original's names for its units | v1 |
| [netcode.spec.md](netcode.spec.md) | Lockstep, the determinism substrate, desync handling | v1 |
| [hosting.spec.md](hosting.spec.md) | Transport, lobby, directory, budget gatekeeper, TURN | v1 |
| [input.spec.md](input.spec.md) | The original's controls 1:1: the button word, bindings, devices | v2 |
| [camera.spec.md](camera.spec.md) | The original's seven chase cameras and the Camera Key | v2 |
| [ui.md](ui.md) | The two UI worlds, the front end, the HUD, deep links, languages | v2 |
| [assets.md](assets.md) | The asset pipeline and licensing | v1 |
| [fcop-fx.md](fcop-fx.md) | The original's projectile and weapon-effect assets, extracted or derived | v1 |

## Ledgers and references

| Document | What it is |
| -------- | ---------- |
| [fcop-fidelity.md](fcop-fidelity.md) | The ledger: one row per assumption about the original, checked against the decompiled executable. A finding about the original goes here, not into an ADR |
| [fcop-re/](fcop-re/) | The readings behind the ledger |
| [fcop-logic.md](fcop-logic.md) | The original's unit logic as reverse-engineered (reference, not a v1 requirement) |
| [cfun-decode-plan.md](cfun-decode-plan.md) | The plan for decoding the original's `Cfun` scripts — executed, four claims retracted |
| [fcop-viz-handoff.md](fcop-viz-handoff.md) | Historical working note, superseded in part |

## Feature specs

The workflow was adopted on 2026-12-08; everything before it was built from
`PLAN.md` phases, whose record is `docs/plan-history.md`.

| Order | Spec | Status | Depends on |
| ----- | ---- | ------ | ---------- |
| 1 | [lazy-maps.md](lazy-maps.md) — the client loads an arena's map data on demand | implemented | ADR-006 |
| 2 | [menu-mode-tabs.md](menu-mode-tabs.md) — Single Player and Multiplayer tabs; the online panel on the page | implemented | — |
| 3 | [online-rejoin.md](online-rejoin.md) — a reload rejoins a relay match; rooms that end | implemented | ADR-004 |
| 4 | [unit-shadows.md](unit-shadows.md) — units throw soft shadows on the arena | todo | ADR-008 |
| 5 | [effect-light.md](effect-light.md) — shots and explosions light walls and units | todo | ADR-007, ADR-008 |

## Backlog: gaps not yet written as specs

Not repeated here, to keep one list each:

- the open boxes and the post-v1 backlog in [`PLAN.md`](../../PLAN.md);
- what still keeps Metropolis apart from the original, in order:
  [`../plans/fidelity-gaps-2026-10.md`](../plans/fidelity-gaps-2026-10.md), with
  the worked-through list before it in
  [`../plans/open-items-2026-10.md`](../plans/open-items-2026-10.md);
- every "waits on RE" row of the fidelity ledger.

An item taken from one of these becomes a feature spec here first, and its row
moves into the table above.
