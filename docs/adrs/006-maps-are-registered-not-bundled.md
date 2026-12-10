# ADR-006: The sim holds a map registry that its host fills; it imports no map data

## Status

Accepted (owner decision, 2026-12-10). Built by
[`docs/specs/lazy-maps.md`](../specs/lazy-maps.md).

## Context

`packages/sim/src/map.ts` imported the six arenas' JSON statically and resolved
`getMapById` from them. Every consumer of the sim therefore carried every
arena: in the client that was 9.8 MB of an 11.8 MB bundle (587 KB of 1072 KB
gzip), downloaded and parsed before the menu shows.

Loading an arena on demand is asynchronous in a browser. The sim is pure,
synchronous TypeScript with no I/O (`AGENTS.md`, determinism rules; ADR-001),
and `getMapById` is called synchronously in about 200 places: the lockstep, the
replay runner, the HUD, the tools and the tests.

## Decision

The sim keeps a **registry** and no data:

- `registerMap(json)` puts one arena's map JSON into the registry (idempotent
  per id); `isMapRegistered(id)` asks.
- `getMapById(id)` stays synchronous with its signature. It answers for the
  built-in test maps and for registered arenas, and throws a "not loaded" error
  for a selectable arena that is not registered.
- `MAP_REGISTRY` (ids and display names of the selectable arenas) stays static
  and needs no data.

**Loading is the host's business.** The client fetches an arena's JSON (one
file of the build per arena) and registers it before anything asks for it; before an online match it registers all of them, so the netcode stays
synchronous. Tools and tests import one module outside the sim's main entry
that imports all arenas statically and registers them.

## Alternatives

- **An async `loadMap(id)` inside the sim** (dynamic `import()` in `map.ts`).
  Rejected: it puts I/O and a promise into the package whose rule is to have
  neither, and every bundler and runtime the sim is portable to would have to
  resolve the import the same way.
- **Make `getMapById` asynchronous.** Rejected: about 200 synchronous call
  sites, among them the lockstep's sim construction at the start signal.
- **Keep the static imports and swap the JSON modules in the client build**
  (a bundler plugin). Rejected: two truths about what the sim imports, one of
  them only in a build config.
- **Shrink the JSON instead** (binary encoding of the height and layer tables).
  Not rejected for good, but it changes the generators' output format and
  still ships all arenas to everyone.

## Consequences

- A host that forgets to register an arena gets an error at the first
  `getMapById`, not a silent fallback. The error names the arena.
- Nothing in the replay format, the wire protocol or the sim's state changes;
  no golden hash moves.
- The client's first download no longer contains five of the six arenas; a
  solo match on another arena fetches 70–133 KB gzip when it starts. Offline,
  an arena that was never fetched cannot be played; the client says so.
- Online matches still load every arena up front. Loading only the host's
  arena would need the lockstep to wait after the start signal — a netcode
  change left for a later spec.
- Anything in the client that needs a figure across all arenas at boot (the
  renderer's instance capacities) can no longer compute it from the data and
  carries it as a checked constant.
