---
status: implemented
created: 2026-12-10
size: M
design: [architecture.md §2 (sim API, map data), ui.md §1 (menu world), ui.md §6 (languages), netcode.spec.md §1]
packages: [sim, client, tools]
sim-hashes: unchanged
---

# Lazy maps: the client loads an arena's map data on demand

## Context

The six arenas' map data (`packages/sim/maps/*.json`, 1.3–2.4 MB each) are
statically imported by the sim's map module, so all of them end up in the
client's single JavaScript file: 9.8 MB of its 11.8 MB, 587 KB of its 1072 KB
gzip (measured 2026-12-10). A player downloads and parses every arena before
the menu shows, though a session uses one or two.

The owner decided (2026-12-10) to load map data per arena. The shape of that
is [ADR-006](../adrs/006-maps-are-registered-not-bundled.md): the sim no longer
imports any map data; it keeps a registry that a host fills
(`registerMap`), and `getMapById` stays synchronous and answers for
registered maps only. The client registers an arena when it is needed; tools
and tests register all of them up front. Loading is the host's business, so
the sim stays free of I/O and of `async`.

Two owner decisions of the same day settle the rest:

- **Online loads everything first.** A client that opens an online match (relay
  or peer-to-peer, by deep link or from the menu) registers all arenas before
  it connects, because the arena is named by the host only at the start signal
  and the lockstep builds its sim at once. The netcode is not touched.
- **A map that cannot be loaded keeps the player in the menu** with a message;
  starting again tries again.

The original loads a mission from disc when it is chosen; loading per arena is
how a browser does the same. It changes no behaviour of the game, so it is
neither a row of the fidelity ledger nor a deviation under ADR-005.

Terms used below:

- **Selectable arena**: one of the six entries of `MAP_REGISTRY` (Urban Jungle,
  Proving Ground, La Cantina, Bug Hunt, Hollywood Keys, Venice Beach).
- **Built-in test maps**: `TEST_MAP_ID` (`test-128`) and `LAYERED_TEST_ID`
  (`layered-test`); they are not selectable and stay part of the sim.
- **Boot arena**: the arena the page builds its first world on — the URL's
  `map` parameter, else Urban Jungle (the menu's backdrop world).
- **Online URL**: a URL with `online=` or `p2p=`. **Opening an online match**:
  such a URL at boot, or the menu action that creates or joins a room or lobby
  — the moment before the client's first request to the relay or lobby.
- **Cannot be loaded**: the request for an arena's map data fails (network
  error, HTTP error such as a chunk of an older deployment that is gone) or
  what arrives is rejected by the sim's map validation.

## Scope

### In scope

- The sim's map registry: registering map data, asking whether an arena is
  registered, `getMapById` for registered arenas, the list of selectable arenas
  (`MAP_REGISTRY`) without their data.
- One module outside the sim's main entry that registers all arenas, for tools
  and tests.
- The client: the arena of the first screen is loaded before the world is
  built; another arena is loaded when a solo match on it starts; all arenas
  before an online match connects; the failure message in English and German.
- The renderer's turret and console capacities, which today read every arena's
  data at boot.
- The size budget: a limit on what the first screen downloads.

### Out of scope

- Loading the arena on demand in an online match — because the lockstep would
  have to wait after the start signal and buffer messages, which is a netcode
  change of its own size (owner decision above).
- Fetching all arenas in the background for offline use — because the owner
  chose the plain failure message; an installed client offline can play the
  arenas it has visited, as it already can only show the meshes it has
  fetched.
- The format or content of the map JSON — because this spec changes where the
  data is loaded, not what it is; the generators' output stays as it is.
- Arena meshes (`.glb`) and their compression — because that is a separate
  experiment with its own measurements.
- A loading indicator beyond what a match start already shows — because a map
  chunk is 70–133 KB gzip and arrives while the arena's mesh (megabytes) is
  loading anyway.

## Acceptance criteria

- [x] AC-01 (always): The sim's main entry (`@metropolis/sim`) imports no map
      data: a bundle of a module that imports only that entry contains none of
      the six arenas' data.
- [x] AC-02 (event): When a selectable arena's committed map JSON is
      registered, then `getMapById` with its id returns a `MapData` deep-equal
      to `loadMapFromJson` of that JSON, for each of the six arenas.
- [x] AC-03 (error): If `getMapById` is called with the id of a selectable
      arena that is not registered, then it throws an error that names the id
      and says the arena is not loaded; an id that is no arena at all still
      throws `unknown map id`.
- [x] AC-04 (always): `MAP_REGISTRY` lists the six selectable arenas with id and
      display name, in today's order, with no arena registered.
- [x] AC-05 (always): The sim's test map and the layered test map resolve by id
      with nothing registered.
- [x] AC-06 (event): When an id is registered a second time, then the second
      registration changes nothing and does not throw (the first data stays).
- [x] AC-19 (error): If map data is registered whose id is not a selectable
      arena, then `registerMap` throws and registers nothing.
- [x] AC-07 (always): `bun test`, `bun run replay:verify` and
      `bun run replay:verify:browser` pass with every golden hash file
      unchanged and `SIM_VERSION` unchanged.
- [x] AC-08 (always): The tools still resolve arenas: `bun run typecheck`,
      `bun run replay:verify`, `bun run balance:pa` and `bun run gen:mapalign`
      exit 0, `gen:mapalign` leaves its generated file byte-identical, and no
      module under `tools/` calls `getMapById` without the all-arenas module
      imported in its program (a test over the tool sources checks it).
- [x] AC-09 (event): When the built client is opened at its bare URL, then the
      menu shows and the browser has requested the map data of exactly one
      arena (the boot arena, Urban Jungle).
- [x] AC-10 (event): When the built client is opened with `?play=1&map=<id>`
      (no online URL) for each of the six arenas, then the match runs (the sim
      ticks) and the browser has requested the map data of that arena only.
- [x] AC-11 (event): When a solo match is started from the menu on an arena
      other than the first screen's, then that arena's map data is requested
      then, and the match runs on it.
- [x] AC-12 (event): When the client opens an online match (relay or
      peer-to-peer, online URL or menu), then the browser has requested all six
      arenas' map data, and they are registered, before its first request to
      the relay or lobby (observed in the browser test as request order).
- [x] AC-13 (error): If an arena's map data cannot be loaded when a solo match
      is started from the menu, then no match starts, the menu shows a message
      that says the arena could not be loaded, in the client's language
      (English and German), and its controls still respond; starting again
      requests the data again.
- [x] AC-14 (error): If any arena's map data cannot be loaded when an online
      match is opened (online URL at boot included), then the client makes no
      request to the relay or lobby and shows the same could-not-be-loaded text
      where it shows a failed connection today, in the client's language; the
      arenas that did load stay registered, and opening again requests the
      missing ones.
- [x] AC-15 (error): If the boot arena's map data cannot be loaded at boot on
      a URL that is not an online URL (`?play=1` deep links included), then the
      page shows the could-not-be-loaded text in the client's language instead
      of an empty or frozen screen.
- [x] AC-16 (always): The renderer's turret and console instance capacities are
      at least what the rule in force before this spec gives over the six
      arenas (turrets: 1.25 × the largest per-arena sum of both bases' turrets,
      turret spots, outpost plates and dummy spots, rounded up, at least 64;
      consoles: 2 × the largest per-arena number of outpost spots, at least
      8), checked by a test over all arenas, and are known without any arena's
      data registered.
- [x] AC-17 (always): The JavaScript the bare URL downloads before the menu
      shows (the entry file, everything it imports statically and the first
      screen's map data) stays under 600 KB gzip, checked by
      `bun run build && bun run budget`.
- [x] AC-18 (always): The size budget's limit on all JavaScript stays at
      1200 KB gzip, and `bun run build && bun run smoke` passes.

## Summary

> Completed: 2026-12-10

- The sim's main entry imports no arena data: it keeps a registry
  (`registerMap`, `isMapRegistered`), `getMapById` answers synchronously for
  registered arenas and the built-in test maps, and `@metropolis/sim/all-maps`
  registers all six for tools and tests (ADR-006).
- The client fetches an arena's JSON when it is needed (`arenaLoader.ts`): the
  boot arena before the world is built, another arena at a solo START, all six
  before an online match connects.
- A load that fails starts nothing and says so in English or German: a box in
  the menu, the lobby's status line or card online, a page message at boot.
- The renderer's turret and console capacities are checked constants, and the
  size budget has a first-load figure (532.6 KB gzip measured, limit 600 KB).

## Technical notes

- The registry's API is decided in ADR-006 (`registerMap`, `isMapRegistered`,
  `getMapById` with its signature, `MAP_REGISTRY` with its shape, and one
  module outside the sim's main entry that registers all arenas for tools and
  tests); the ACs name it because it is the sim's public interface.
- "Requested the map data of" in AC-09 to AC-12 is observed in the browser
  test as network requests; the test has to be able to tell one arena's map
  data from another's request.
- `getMapById` returns a newly built `MapData` on every call, as before this
  spec: callers own what they get (the HUD and the tests rely on it), and
  caching would be a behaviour change outside this spec.

## Edge cases

| Scenario | Expected behavior |
| -------- | ----------------- |
| `?map=<unknown id>` deep link | Unchanged by this spec: `getMapById` throws `unknown map id` as before; no map data is requested for it |
| Map data arrives but fails the sim's validation (truncated, wrong build) | Treated as "cannot be loaded": nothing is registered, the message of AC-13/14/15 |
| The entry file is newer than the deployment's map chunks (stale tab, chunk gone) | The request fails: the message; a reload fetches the current build |
| A request that never answers | No timeout of ours: nothing starts until the browser gives up, then the message. The menu stays responsive meanwhile |
| A solo start on arena B while arena A's start is still loading | The last start wins: one match, on B; A's data, if it arrives, is registered and unused |
| `?map=test-128` or the layered test map | Runs with no arena data requested (AC-05) |
| Solo match started on the arena already loaded | No second request; the match starts as today |
| Two quick starts on the same unloaded arena | One match starts; the data is requested once or twice but registered once (AC-06) |
| Back/forward after a menu start (page reloads, as today) | The reloaded deep link loads its own arena (AC-10) |
| Online guest whose URL names another arena than the host's | All arenas are registered (AC-12), the host's is used as today |
| Fetch fails at boot on the bare URL (offline, first visit) | The message of AC-15; a reload tries again |
| A replay or pin tool run under Bun | All arenas registered up front by the tools' module; nothing is fetched |

## Assumptions

| Assumption | Reason | Risk |
| ---------- | ------ | ---- |
| The service worker's runtime cache picks the map chunks up like any other `/assets/*` file | It caches every same-origin GET it serves (`public/sw.js`) | Low: a visited arena is then available offline without further work |
| 600 KB gzip is reachable for the first screen | 1072 KB total minus 587 KB of maps plus Urban Jungle's 70 KB is about 555 KB | Low: if the measure lands above, that is an AC that turns out wrong — a stopping point, not a number to raise |
| Loading all arenas before an online match is acceptable | It is what every client does today before the menu, and the owner chose it over a netcode change | None against today |
| No own timeout for a hanging request is needed | The browser ends a dead connection itself, and the menu stays usable meanwhile | Low |
| The first registration winning (AC-06) hides no error | A build ships one version of each arena's data | Low |

## Open questions

## Evidence

| AC    | Test | Status | Commit |
| ----- | ---- | ------ | ------ |
| AC-01 | `packages/sim/test/mapRegistry.test.ts` "bundles no arena data; the all-arenas module bundles all of it" | verified | 44a4127 |
| AC-02 | `packages/sim/test/mapRegistry.test.ts` "answers with what loadMapFromJson builds from the committed JSON" | verified | 44a4127 |
| AC-03 | `packages/sim/test/mapRegistry.test.ts` "says a selectable arena is not loaded, and an unknown id is unknown" | verified | 44a4127 |
| AC-04 | `packages/sim/test/mapRegistry.test.ts` "lists the six selectable arenas, in order, without their data" | verified | 44a4127 |
| AC-05 | `packages/sim/test/mapRegistry.test.ts` "resolves the built-in test maps" | verified | 44a4127 |
| AC-06 | `packages/sim/test/mapRegistry.test.ts` "keeps the first registration of an id" | verified | 44a4127 |
| AC-07 | `bun test`, `bun run replay:verify`, `bun run replay:verify:browser` (full gates); no file under `packages/sim/test/goldens/` and no `SIM_VERSION` in the diff | verified | 44a4127 |
| AC-08 | `packages/sim/test/mapRegistry.test.ts` "register every arena wherever they resolve one by id"; `bun run typecheck`, `replay:verify`, `balance:pa`, `gen:mapalign` (output unchanged) | verified | 44a4127 |
| AC-09 | `bun run build && bun run smoke`: `tools/determinism/src/smokeMaps.ts` "the menu asked for Urban Jungle only" | verified | 9ac4459 |
| AC-10 | smoke: `smokeMaps.ts` "each arena's deep link asked for its own data and ran" | verified | 9ac4459 |
| AC-11 | smoke: `smokeMaps.ts` "a failed START stays in the menu, the next one loads and runs" (the menu is opened on La Cantina, START is on Urban Jungle; the pushed URL names `map=urban-jungle`) | verified | 44a4127 |
| AC-12 | smoke: `smokeMaps.ts` "an online URL asks for all six arenas before it connects" (`?online=`, `?p2p=`) and "HOST from the menu loads every arena first, and says when one is missing" (room code and lobby) | verified | 44a4127 |
| AC-13 | smoke: `smokeMaps.ts` "a failed START stays in the menu, …" (German text, no match, OK, START again); `packages/client/test/arenaLoader.test.ts` "a failed request registers nothing", "the next call asks again, …"; both languages: `packages/client/test/i18n.test.tsx` | verified | 44a4127 |
| AC-14 | smoke: `smokeMaps.ts` "an online URL with an arena missing does not connect and says why", "an online URL whose boot arena is missing says so on the same card", "HOST from the menu loads every arena first, and says when one is missing" (no relay request, the text in the dialog's status line, a second HOST asks for the missing arena only); `arenaLoader.test.ts` "all arenas: one failing rejects, the others stay, a retry asks only for it" | verified | 44a4127 |
| AC-15 | smoke: `smokeMaps.ts` "a boot arena that cannot be loaded says so" (English and German) | verified | 44a4127 |
| AC-16 | `packages/client/test/greybox.test.ts` "cover every arena by the rule they were computed with" | verified | 44a4127 |
| AC-17 | `tools/determinism/test/clientBudget.test.ts` "the first load is the code and the boot arena; …", "the first load is under 600 KB gzip …"; `bun run build && bun run budget` (532.6 KB) | verified | 9ac4459 |
| AC-18 | `clientBudget.test.ts` "the first load is under 600 KB gzip and all code and maps stay under 1200 KB"; `bun run build && bun run smoke` | verified | 9ac4459 |
| AC-19 | `packages/sim/test/mapRegistry.test.ts` "refuses data whose id is no selectable arena" | verified | 44a4127 |

## Decisions

- 2026-12-10 (owner): load map data per arena; online registers all arenas
  before connecting; a failed load keeps the player in the menu with a
  message. Architecture in ADR-006.
- 2026-12-10 (build): an arena's map data is a JSON file of the build that the
  client fetches (`packages/client/src/arenaLoader.ts`), not a JavaScript
  chunk it imports: a failed `fetch` can simply be repeated (a failed dynamic
  import is cached by some browsers), a file of another deployment or a
  fallback page is recognised as "not this arena's data", and `JSON.parse` is
  the fastest way to read 1–2 MB of it.
- 2026-12-10 (build): `registerMap` runs the sim's validation
  (`loadMapFromJson`) before it registers, so "what arrives is rejected"
  registers nothing without the client knowing the format.
- 2026-12-10 (build, after the first acceptance round): on an online URL whose
  **boot arena** cannot be loaded there is no world to carry the connection
  card, so the boot builds that card itself (`#lobby .lobby-card`) and shows
  the text there, as AC-14 asks; a URL that is not online gets AC-15's page
  message.
- 2026-12-10 (build): the size budget's "JS" figure counts the arenas' JSON
  files along with `*.js`, so its 1200 KB limit guards what it guarded while
  the maps were inside the bundle; "first load" is the new figure.
- 2026-12-10 (build): the service worker was registered on the page's `load`
  event. The boot now waits for the arena's data, so `load` can be past by
  then; it registers at once in that case (found by the smoke test).
- 2026-12-10 (build): `bun test` registers all arenas through a preload
  (`bunfig.toml`); what the registry and the loader do with nothing registered
  is tested in a process of its own (`mapRegistryHarness.ts`,
  `arenaLoaderHarness.ts`).
- 2026-12-10 (build): red runs. The registry tests failed first on the missing
  API (`Export named 'isMapRegistered' not found`), then AC-08's on the twelve
  tool modules without the import. The loader, budget and browser checks were
  written with their code; the smoke test's first run was red on the service
  worker above.
- New public API: sim `registerMap`, `isMapRegistered`, entry
  `@metropolis/sim/all-maps`; client `ensureArena`, `ensureAllArenas`,
  `TURRET_CAPACITY`, `CONSOLE_CAPACITY`; `MenuOptions.onSelect` returns a
  promise; budget `firstLoadGzip`; texts `arena.loadFailed`, `box.arena`.
