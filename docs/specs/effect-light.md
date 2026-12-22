---
status: todo
created: 2026-12-22
size: S
design: [fcop-fx.md, architecture.md]
packages: [client]
sim-hashes: unchanged
---

# Effect light

## Context

The enhanced weapon effects (ADR-007) light only a flat disc on the floor.
Walls and units beside a shot or an explosion stay as dark as before. ADR-008
adds light that falls on them.

Terms: a **flash** is a short light at a point in the arena, with a colour, a
reach in metres and a brightness that falls to zero over its time. Its
**strength** at a moment is its brightness then times its reach. **Surfaces** are
the arena's textured terrain with its upper decks and walls, and the opaque
faces of the original's models: every unit, the scenery, lifts and pickups.

## Scope

### In scope

- A flash for every muzzle flash and every explosion the enhanced weapon effects
  draw.

### Out of scope

- A flash for an impact or the change of form — because impacts come many a
  second and would push out the lights that matter.
- Flashes that throw shadows or stop at walls — because each would cost a
  shadow pass; a flash may shine through a thin wall.
- A switch of its own — because it is part of "Enhanced weapon effects".

## Acceptance criteria

- [ ] AC-01 (event): When the enhanced effects draw a muzzle flash or an
      explosion, a flash starts at its place, unless AC-04 leaves it out; an
      explosion's has a greater reach than a muzzle flash's.
- [ ] AC-02 (state): While a flash is lit, a surface within its reach that faces
      it is brightened in the flash's colour, less with distance; a surface
      beyond its reach is unchanged. A mid-grey wall 1 m from a fresh explosion
      gains at least 20/255 in its red channel.
- [ ] AC-03 (event): When a flash's time is over (at most 0.15 s for a muzzle
      flash, 0.6 s for an explosion, about as long as the drawn flash and fire), it adds no light.
- [ ] AC-04 (always): At most 6 flashes are lit at once; when a further one
      starts, it replaces the one of least strength at that moment, unless its own
      is less than that (6, because every surface pixel adds up all of them).
- [ ] AC-05 (state): While the enhanced weapon effects are off, no flash is lit;
      switching them off puts out those that are.
- [ ] AC-06 (state): While the sim is paused, a flash neither fades nor ends.
- [ ] AC-07 (event): When a match ends or another arena is loaded, every flash
      is put out.
- [ ] AC-08 (always): Starting, fading and drawing flashes allocates nothing in
      the frame loop.

## Edge cases

| Scenario | Expected behavior |
| -------- | ----------------- |
| A rapid gun fires every tick | Its flashes stay within the 6; one takes the place of an explosion only once that has faded below it |
| Two flashes overlap | Their light adds up |
| The arena mesh is missing (greybox terrain) | The terrain may stay unlit; nothing fails |
| The camera changes (Camera Key, fly camera) | The light stays at its place in the arena |

## Open questions

## Evidence

| AC    | Test | Status | Commit |
| ----- | ---- | ------ | ------ |
| AC-01 | starts with a muzzle flash and an explosion, at its place, the explosion's reaching further — packages/client/test/fxLights.test.ts | built |        |
| AC-02 | checkEffectLight — tools/determinism/src/smokeGraphics.ts (`bun run smoke`); the surfaces that read it — fxLights.test.ts | built |        |
| AC-03 | fades and is out within 0.15 s for a muzzle flash, 0.6 s for an explosion — fxLights.test.ts | built |        |
| AC-04 | the six lit at once (2 tests) — fxLights.test.ts | built |        |
| AC-05 | is not lit with the effects off, and goes out when they are switched off — fxLights.test.ts; checkEffectLight | built |        |
| AC-06 | neither fades nor ends while the sim is paused — fxLights.test.ts; checkEffectLight | built |        |
| AC-07 | goes out with the match — fxLights.test.ts | built |        |
| AC-08 | starting, fading and handing over keep the same arrays — fxLights.test.ts | built |        |

## Decisions

- 2026-12-22 (owner): part of the "Enhanced weapon effects" switch.
- 2026-12-22: not three's point lights but one patch on the materials
  (`render/fx/lights.ts`), because the units are drawn unlit by three and a
  changing number of lights recompiles every program.
- 2026-12-22: the smoke test measures on the arena's grey floor 1 m under the
  blast, not on a wall, because every surface runs the same patch and the floor
  is at hand wherever the match starts.
