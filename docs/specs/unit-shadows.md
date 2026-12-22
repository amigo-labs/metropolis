---
status: todo
created: 2026-12-22
size: S
design: [architecture.md (snapshot interface), ui.md §4]
packages: [client]
sim-hashes: unchanged
---

# Unit shadows

## Context

Units throw no shadow, so they seem to float, and an aircraft's height over the
ground cannot be read. The original has no shadows; ADR-008 adds them.

Terms: a **unit** is an X1-Alpha, tank, jet, Dreadnought, Flying Fortress, Sky
Captain or turret. The **arena** is the arena's textured terrain with its upper
decks and walls. A **software renderer** is one `isSoftwareRenderer` names
(SwiftShader, llvmpipe). The **shadow area** is the part of the arena in which
shadows are drawn. The **view's ground point** is where the camera's axis meets
the height of the local player's mech, at most 40 m from the camera; with an
axis that does not go down, the point 40 m ahead.

## Scope

### In scope

- Soft shadows of units on the arena.
- A Preferences switch, on by default, and `?shadows=on|off`.

### Out of scope

- Shadows thrown by the arena or its scenery — because the original's textures
  have their shading painted in, and a second one would contradict it.
- Shadows on units, lifts and scenery — because those are shaded by the
  original's own light rule (`fcop-fidelity.md` G13), which knows no shadow.
- Shadows of projectiles and effects — because they are small, bright or short.

## Acceptance criteria

- [ ] AC-01 (state): While shadows are on, every unit drawn in the shadow area throws a shadow and
      no projectile, pickup, scenery or effect does.
- [ ] AC-02 (state): While shadows are on, the arena in the shadow area is darkened
      where a unit stands between it and the scene's key light: a level floor
      keeps between 35 % and 75 % of its display value there.
- [ ] AC-03 (state): While shadows are on, the shadow area follows the view: it
      contains everything within 24 m of the view's ground point (the chase
      cameras show no ground farther from it at the bottom and the sides of the
      screen).
- [ ] AC-04 (always): Without a stored choice shadows are on, and off on a
      software renderer; a stored choice survives a reload and leaves the other
      graphics choices as they are.
- [ ] AC-05 (option): Where `?shadows=on` or `?shadows=off` is given, it decides
      the state at boot over the stored choice and over the software renderer.
- [ ] AC-06 (event): When the player confirms Preferences with a changed
      "Unit shadows" / "Einheitenschatten" switch, the choice is stored and
      applies without a reload; Cancel changes nothing.
- [ ] AC-07 (state): While shadows are off, no shadow is drawn or computed.
- [ ] AC-08 (state, manual: visual design): While shadows are on, a walking
      mech's shadow meets its feet and moves without flicker as the camera
      moves.

## Edge cases

| Scenario | Expected behavior |
| -------- | ----------------- |
| A unit on an upper deck | Its shadow falls on the deck; it may also fall on the floor below, because the arena throws none itself |
| The arena changes (menu preview, online join) | The new arena shows shadows, or not, as switched |
| The arena mesh is missing (greybox terrain) | Shadows may be absent; nothing fails |
| Local storage is unreadable or corrupt | As without a stored choice (AC-04); a change holds for the session |
| A URL parameter decided the boot state | Preferences shows the stored choice, not the parameter's; confirming it untouched stores and changes nothing, as with Bloom |

## Open questions

## Evidence

| AC    | Test | Status | Commit |
| ----- | ---- | ------ | ------ |
| AC-01 | every unit's meshes throw one, projectiles and consoles do not — packages/client/test/unitShadows.test.ts | built |        |
| AC-02 | compareShadow — tools/determinism/src/smokeGraphics.ts (`bun run smoke`) | built |        |
| AC-03 | the area holds 24 m around the view's ground point, wherever it looks — unitShadows.test.ts | built |        |
| AC-04 | on by default, a stored choice kept, the others left alone; ?shadows=on\|off over the choice and the software renderer — unitShadows.test.ts | built |        |
| AC-05 | ?shadows=on\|off over the choice and the software renderer — unitShadows.test.ts | built |        |
| AC-06 | checkSwitches (stores on Ok only), compareShadow (applied live) — smokeGraphics.ts | built |        |
| AC-07 | off: the light throws nothing and its map is freed — unitShadows.test.ts | built |        |
| AC-08 |      | open   |        |

## Decisions

- 2026-12-22 (owner): on by default, with a switch.
- 2026-12-22: the arenas' triangles are turned to their normals when they load,
  because no light the shadows could take away reached a floor before.
- 2026-12-22: the Preferences dialog's Display group is two columns wide with
  the two sub-dialogs' buttons under it, because a fifth switch did not fit
  beside them.
