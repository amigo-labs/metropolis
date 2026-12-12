# ADR-005: Only the original counts, with named platform exceptions

## Status

Accepted (owner's rule of 2026-10-13). Supersedes the owner's rule of
2026-10-11, "the original wins", where that rule let things the original does
not have keep Metropolis' own design.

## Source

[`docs/specs/fcop-fidelity.md`](../specs/fcop-fidelity.md) (head),
[`docs/plan-history.md`](../plan-history.md) "Phase 14 — The original, 100 %",
[`docs/plans/open-items-2026-10.md`](../plans/open-items-2026-10.md).

## Context

Metropolis began as a spiritual successor to Future Cop: L.A.P.D.'s Precinct
Assault with rules, controls, a menu and a look of its own. With the original's
executable decompiled (`amigo-labs/fcop-reverse-engineering`), the rule of
2026-10-11 made the original authoritative wherever the reverse engineering
establishes a rule or a number, and let everything the original does not have
keep Metropolis' design. Two days later the owner sharpened it.

## Decision

Everything Metropolis does that the original's Precinct Assault does not do
goes back to the original. Modernising starts only once all of it stands.

Where the reverse engineering has not answered yet, the Metropolis value stays,
its ledger row says "waits on RE", and the gap becomes an RE target.

Platform exceptions that stay:

- online 1v1 and its lobby (lockstep, relay, P2P, the PWA);
- the debug tools (fly camera, verification pins, `?sandbox`);
- the HD textures **as an option** — Classic, the original's texels, is the
  default.

## Consequences

- The fidelity ledger is where a claim about the original is recorded and
  checked; a new assumption gets a row, not an ADR.
- Back to the original explicitly: the controls 1:1 (keyboard and gamepad,
  digital, the original's bindings; the mouse off), and the front end — the
  invented Preact menu was replaced by the original's screen and dialogs.
- **Touch controls were removed** (Phase 11 shipped them, Phase 14 wave 3 took
  them out): their sticks produced the stick-and-aim input the original's
  button word replaced. They wait for the modernisation; the code is in git
  history.
- Later owner decisions named in the specs are additions on top of this rule,
  each recorded where it applies: the HTML HUD and the front end's HTML pickers
  for sharpness at any size (`ui.md`), the five extra-weapon switches under
  "Game rules", the WASD preset as the default, the two languages
  (`ui.md` §6), and the enhanced weapon effects on top of the original's
  records ([ADR-007](007-enhanced-weapon-effects.md)).
