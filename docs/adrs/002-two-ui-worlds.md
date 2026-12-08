# ADR-002: Two UI worlds — a Preact menu, a raw-DOM HUD

## Status

Accepted and shipped.

## Source

[`docs/specs/ui.md`](../specs/ui.md) §0–1, `AGENTS.md` "Hard rules — renderer"
rule 6.

## Context

The client has two kinds of interface with opposite needs. The menu is an
application — the original's front-end screen, its dialogs, the lobby — shown
while no match is drawn. The HUD and the in-match overlays live inside the
frame loop, whose budget is zero allocations per frame (renderer rule 1).

## Decision

The two never mix.

- **Menu world** (`src/menu/`): Preact, declarative, state → re-render; it may
  allocate freely.
- **Frame-loop world** (`src/render/hud/` and the in-match overlays): raw DOM,
  written only when a value changes, zero allocations per frame.
- The one in-match dialog, the original's in-game menu, is a Preact island that
  mounts on Escape, renders only on its own input events and is never called by
  the frame loop.

## Alternatives

Ruled out in the spec, with the reason:

- **Preact inside the frame loop** — a scheduler that batches and diffs cannot
  promise the frame budget.
- **react-three-fiber** — it would own the scene graph and allocate per frame.
- **A canvas-owning UI framework** — it renders into its own WebGL context and
  would fight Three for it.

## Consequences

- No `dangerouslySetInnerHTML`: lobby names are other players' text, and JSX's
  escaping is what stands between a lobby list and stored XSS.
- Menu components that tests render to a string stay hook-free.
- Text follows the split: the menu resolves its strings while rendering, the
  frame-loop world once at construction (`ui.md` §6).
