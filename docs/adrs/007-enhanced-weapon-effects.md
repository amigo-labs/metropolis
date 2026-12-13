# ADR-007: Enhanced weapon effects on top of the original's records

## Status

Accepted (owner's decision of 2026-12-12). An addition on top of
[ADR-005](005-only-the-original-counts.md), like the HD textures.

## Context

The weapon effects are the original's effect records, drawn the way the
reverse engineering reads their drawers (`docs/specs/fcop-fx.md`,
`fcop-fidelity.md` E1–E13). Next to a present-day game they read thin: small
flashes, no smoke, no light on the ground. The owner asked for better muzzle
flashes, impacts and explosions, and chose from three variants of each, shown
as before/after clips (`bun run verify:fxclips`, PR #100).

## Decision

A layer of Metropolis' own particles is drawn **on top of** the original's
records, which stay unchanged (`packages/client/src/render/fx/enhance.ts`). It
reads the same sim events as the sound cues and draws, per the owner's choice:

- **muzzle flash — "heavy"** (variant C): a big flash that lights the ground, a
  tongue of fire, sparks, lingering smoke;
- **impact — "dust and sparks"** (variant B): a flash, puffs of dust, a few
  sparks;
- **explosion — "cinematic"** (variant C): flash and glow on the ground, a ring,
  a cluster of fire with two late bursts, sparks, rising embers, a thick column
  of smoke. A rocket's or mortar's blast and every unit's death.

It is on by default. Preferences' Display group carries a switch for it
("Enhanced weapon effects" / "Verbesserte Waffeneffekte", stored with the other
graphics preferences, applied at once); `?fxplus=off|on` decides the boot state
over the stored choice, for comparing against the original.

## Alternatives

- **Replacing the original's records** with new effects: loses the fidelity
  work of Phase 14 wave 4, and the records also carry sound and timing.
- **Off by default, as an option** (the HD textures' model): the owner chose
  the look as the game's.
- **The other two variants of each group** (a crisp flash or a burst of flame;
  sparks only or an energy burst; a fireball or a shockwave): shown and not
  chosen; the code is in git history (PR #100's first commit).

## Consequences

- Client only: the sim, its hashes and the goldens are untouched; peers can
  draw the layer differently without a desync.
- Rendering rules hold: one pool, two instanced draws, no allocation in the
  frame loop, everything on the sim's clock (paused with the sim).
- A comparison with the original (the owner's side-by-side look,
  `fcop-fidelity.md`) is made with `?fxplus=off`.
- The Preferences dialog's Display group grew a fourth switch and the game
  rules group moved down by one row, both inside the template's 277 x 158 DLU.

## Addendum: the transform (2026-12-13, choice open)

The owner asked for the same on the X1-Alpha's change of form, which the
original draws as its legs' and cockpit's own animation, a ten-strand link and
a flash (`fcop-fidelity.md` G11, E5). The layer now follows a transforming
mech for the 41 ticks of the change (`EV_TRANSFORM`), again on top of the
original's records and under the same Preferences switch. Three candidates,
as with the weapon effects, chosen by `?fxtransform=`:

- **energy** (the default while the choice is open): rings of blue light
  closing in on the mech, sparks climbing its hull, a flash and a ring when
  the change is done;
- **thrust**: rising to hover, the jets light the ground and blow the dust
  out from under it; dropping to its legs, sparks fall from the joints and it
  lands in a ring of dust;
- **shock**: a white flash and two rings at the start, the hull pulsing, a
  second flash with rising embers at the end.

`?fxtransform=all` draws the three at once, for comparison.
`FX_CLIPS_SCENE=transform bun run verify:fxclips` records them side by side.
Once the owner has chosen, the other two leave the code and this addendum
names the one that stayed.
