# Architecture decision records

One file per decision, `NNN-<slug>.md`, numbered in the order they were
recorded. An ADR says what was decided, why, what was considered instead and
what follows from it — in a page, so that the reason is still findable when the
code that embodies it has changed three times.

**What belongs here:** a decision that crosses a package boundary, fixes a file
or wire format, adds a dependency, shapes a public interface, or removes a
feature. **What does not:** how the original game behaves — that is a finding,
and its home is a row in [`../specs/fcop-fidelity.md`](../specs/fcop-fidelity.md);
and how a subsystem works in detail — that is its design spec in
[`../specs/`](../specs/README.md), which an ADR points to instead of repeating.

ADRs 001–005 were written down on 2026-12-08 from decisions already made and
documented elsewhere in the repository; each names its source. They record,
they do not decide anew: where an ADR and its source disagree, the source wins
and the ADR is wrong.

| ADR | Decision | Status |
| --- | -------- | ------ |
| [001](001-deterministic-lockstep-pure-ts-sim.md) | Lockstep on a pure-TypeScript sim that uses only IEEE-exact operations | accepted |
| [002](002-two-ui-worlds.md) | Two UI worlds: a Preact menu, a raw-DOM HUD | accepted |
| [003](003-couch-splitscreen-removed.md) | Couch splitscreen removed; the multi-view renderer stays | accepted |
| [004](004-p2p-over-turn-relay-as-fallback.md) | Online matches run peer-to-peer over TURN; the Durable Object relay is the fallback | accepted |
| [005](005-only-the-original-counts.md) | Only the original counts, with named platform exceptions | accepted |
| [006](006-maps-are-registered-not-bundled.md) | The sim holds a map registry that its host fills; it imports no map data | accepted |
| [007](007-enhanced-weapon-effects.md) | Enhanced muzzle flashes, impacts and explosions drawn on top of the original's records | accepted |
| [008](008-unit-shadows-effect-light.md) | Unit shadows and effect light on top of the original | accepted |

## Writing a new one

Take the next free number. Keep the headings of the existing files: Status,
Source (if it records something documented elsewhere), Context, Decision,
Alternatives, Consequences. A decision that replaces an older one says so in
both files (`Status: superseded by ADR-NNN`); an ADR is never deleted. Commit
it together with the spec or the code it belongs to.
