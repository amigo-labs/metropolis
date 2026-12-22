# ADR-008: Unit shadows and effect light on top of the original

## Status

Accepted (owner's decision of 2026-12-22). An addition on top of
[ADR-005](005-only-the-original-counts.md), like the HD textures and
[ADR-007](007-enhanced-weapon-effects.md).

## Context

The owner asked for the graphics to be polished further. Screenshots of five of
the six arenas showed what stands out: units throw no shadow and seem to float,
several arenas are so dark that floor and walls run together, and an explosion
lights nothing but a disc on the floor. The original draws neither shadows nor
effect light, so ADR-005 alone would keep them out.

## Decision

Two additions, client only, the original's drawing unchanged beneath them:

- **unit shadows** ([`unit-shadows.md`](../specs/unit-shadows.md)): on by
  default, a Preferences switch of its own;
- **effect light** ([`effect-light.md`](../specs/effect-light.md)): part of the
  enhanced weapon effects and their switch (ADR-007).

The darkness needed no addition. It was a defect: the arenas' triangles are
wound against their normals, so no directional light reached a floor
(`packages/client/src/render/meshMap.ts` `windWithNormals`).

## Alternatives

- **Off by default** (the HD textures' model): the owner chose the look as the
  game's.
- **A brightness curve over the frame**: chosen first, from three strengths,
  and dropped by the owner once the repaired light alone gave about the same
  brightness.
- **A round blob under each unit** instead of a cast shadow: it needs the
  height of the surface under the unit on every deck, and says less about shape.

## Consequences

- The sim, its hashes and the goldens are untouched.
- A comparison with the original (`fcop-fidelity.md`) is made with
  `?shadows=off&fxplus=off`.
- On a software renderer the shadows start off, as Bloom does, so CI does not
  pay for them.
