# ADR-001: Lockstep on a pure-TypeScript sim that uses only IEEE-exact operations

## Status

Accepted and shipped (Phase 0 for the sim, Phase 6 for the netcode).

## Source

[`docs/specs/netcode.spec.md`](../specs/netcode.spec.md) §1–2 ("the critical
decision — resolved"), [`docs/specs/architecture.md`](../specs/architecture.md)
§0, `AGENTS.md` "Stack" and "Hard rules — determinism".

## Context

Solo, online and replays are to be one simulation that differs only in where
its inputs come from. Online that means lockstep: the peers exchange inputs,
never world state, so every client must compute bit-identical state on every
JavaScript engine. A desync is a ruined match. IEEE-754 pins `+ − × ÷` and
`sqrt`; ECMAScript leaves the transcendental `Math.*` functions to the engine,
and those are what silently desync lockstep games.

## Decision

`packages/sim` is pure TypeScript on float64 — no Rust, no WASM, no fixed
point — and guarantees determinism by restricting itself to the operations
IEEE-754 specifies exactly:

- arithmetic `+ − × ÷`, `Math.sqrt`, `floor/ceil/abs/min/max/sign`, `Math.imul`
  and integer bitwise operations; no engine-dependent transcendental;
- trigonometry from `simMath.ts`: a committed sine lookup table and a
  polynomial `atan2`;
- a seeded mulberry32 in the sim state, the tick counter as the only clock,
  entity storage iterated in dense id order;
- a 32-bit FNV-1a hash of the canonical state every tick. Golden replays assert
  the whole hash sequence, in Bun (JavaScriptCore) and in Chromium (V8).

## Alternatives

Both are on record in the netcode spec as considered and not adopted:

- **Fixed-point integers (Q16.16).** A harder guarantee in theory; in
  JavaScript it needs `BigInt` or split multiplies, which adds complexity and
  bug surface for no gain over the restricted-float subset that already passes
  cross-engine goldens. To be revisited only if goldens ever drift on a target.
- **A Rust → WASM sim core.** A build toolchain, a JS↔WASM bridge and a rewrite
  of a working sim, against the repository's TypeScript-only charter. Its one
  unique upside is a server-side shadow sim for anti-cheat, a speculative v2
  concern.

## Consequences

- The determinism rules are non-negotiable and are in `AGENTS.md`; a change
  that moves a golden hash regenerates the goldens in the same commit with the
  reason, and bumps `SIM_VERSION`.
- The sim has no DOM, no Three, no I/O and no `async` in the tick; the renderer
  reads it only through the snapshot functions, and the relay never simulates.
- CI proves it on two engines on every push (jobs `check` and `determinism`).
