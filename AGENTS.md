# amigo-metropolis

Browser-based arena strategy-action game. Spiritual successor to the *Precinct Assault*
mode of Future Cop: L.A.P.D. (1998).
Codename: **Metropolis**. Display title: **Metropolis**.

Solo vs. AI and online 1v1 — all driven by one deterministic lockstep
simulation. (Couch splitscreen shipped in Phase 5 and was later removed by
owner decision; the multi-view renderer infrastructure remains for post-v1 2v2.)


## Agent skills

Skills live in `.agents/skills/` — read by Codex, Gemini CLI, Copilot, Cursor and other agents — and are mirrored to `.claude/skills/` (Claude Code) and `.grok/skills/` (Grok). Claude Code reads this file through `CLAUDE.md`, which only imports it.

- **This repository's own:** `verify-pin`. Edit it in `.agents/skills/` only, then run `node .agents/sync.mjs --mirror`.
- **Shared, vendored from [amigo-labs/skills](https://github.com/amigo-labs/skills):** the spec workflow (`spec`, `spec-build`, `spec-check`, `spec-extract`, `spec-fix`) and `qa`. Never edit the copies here: change them there and run `node .agents/sync.mjs`. How they are used is in "Spec-driven workflow" below; what they need to know about this repository is in "Spec workflow profile".

`node .agents/sync.mjs --check` fails when a mirror is stale or a vendored file was edited (`.agents/skills.json` lists the skills, `.agents/skills.lock.json` their hashes). The gate commands are in `.agents/gates.json`; the Claude Code hooks in `.claude/hooks/` (`.claude/settings.json`) run them — the `stop` list after a turn that changed code, the `fast` list before a commit — and refuse new suppressions.

## Stack

- **TypeScript only.** No Rust/WASM in this repo. The sim is portable pure TS.
- Bun (runtime, tests, workspaces), oxlint (lint) + oxfmt (format), TypeScript strict.
- `packages/sim` — pure deterministic simulation. No DOM, no Three, no I/O.
- `packages/client` — Three.js (WebGL2) renderer, input, interpolation, PWA shell.
- `packages/server` — Cloudflare Worker + Durable Object lockstep relay.
- Specs live in `docs/specs/`. Read them before implementing. They are the source
  of truth; if code and spec disagree, raise it — don't silently pick one.

## Commands

- `bun install` — install workspace deps
- `bun test` — run all tests (sim tests must pass before any commit)
- `bun run lint` — oxlint + `oxfmt --check`
- `bun run format` — oxfmt (write)
- `bun run dev` — client dev server
- `node .agents/skills/qa/scripts/gates.mjs fast` — the gates before a commit
  (lint, typecheck, tests, golden replays); `… full` mirrors CI, browser jobs
  included (`.agents/gates.json`)
- `bun run replay:verify` — run golden replays against current sim (Phase 0+)
- `bun run replay:verify:browser` — the same goldens in Chromium (V8) and Bun
  (JavaScriptCore); CI job `determinism`
- `bun run build` then `bun run smoke` / `bun run budget` — boot the built
  client in headless Chromium (menu → solo match, the portrait layout, a relay
  rejoin) and check its size budget;
  CI job `client`

## Hard rules — determinism (packages/sim)

Violating any of these causes multiplayer desyncs. They are non-negotiable.

1. **No transcendental `Math.*` in sim code.** Banned: `sin, cos, tan, atan2, asin,
   acos, pow, exp, log, sqrt` variants that are engine-dependent — of these, plain
   `Math.sqrt` IS allowed (IEEE-exact), the rest are NOT. Use `simMath.ts`
   (lookup-table sin/cos, polynomial atan2). Prefer direction vectors + normalize
   over angles wherever possible.
2. **Allowed arithmetic:** `+ - * /`, `Math.sqrt`, `Math.floor/ceil/abs/min/max/sign`,
   integer bitwise ops. These are IEEE-754-exact and identical across V8/JSC/SpiderMonkey.
3. **PRNG:** seeded mulberry32 in sim state. Never `Math.random()` in sim code.
4. **Time:** the sim knows only its tick counter. Never `Date.now()`,
   `performance.now()`, or wall-clock anything inside `packages/sim`.
5. **Iteration order:** entity storage is an array indexed by dense entity id;
   iterate in id order. Never iterate `Map`/`Set`/object keys where insertion
   order could differ between peers.
6. **Sim hash:** every tick produces a 32-bit FNV-1a hash over canonical state.
   Golden replay tests assert hash sequences. Any sim change that alters hashes
   requires regenerating goldens in the same commit, with justification in the
   commit message.
7. Sim is synchronous and single-threaded. No `async` inside the tick.

## Hard rules — renderer (packages/client)

1. **Zero allocations in the frame loop.** No `new Vector3()`, no array literals,
   no closures created per frame. Preallocate scratch objects at module scope.
2. `matrixAutoUpdate = false` for everything; write instance matrices directly.
3. One `InstancedMesh` per entity archetype (tank, plane, projectile, turret…).
   The X1-Alpha is one too: its skeletons are posed in the vertex shader from a
   bone table (`render/avatarRig.ts`). The declared exceptions are parts that
   have transforms of their own in the original — a turret's base and gun, the
   Dreadnought's guns (`render/arenaUnits.ts`) — still without an `Object3D`
   tree. Any further split needs the same justification in writing
   (`assets.md` §4).
4. The renderer reads sim state ONLY via the snapshot interface
   (`docs/specs/architecture.md#snapshot`). Never reach into sim internals.
5. Renderer must stay swappable: no sim logic in client, no Three types in sim.
6. **Two UI worlds, never mixed** (`docs/specs/ui.md`): the menu renders with
   Preact and may allocate; the HUD and in-match overlays are raw DOM,
   write-on-change, and bound by rule 1. No Preact, no react-three-fiber and no
   canvas-owning UI framework anywhere in the frame loop.

## Assets (see docs/specs/assets.md)

- No license restriction on committed assets — any source is fine, including
  purchased packs and CC0/CC-BY assets.
- The original Future Cop: L.A.P.D. may be used directly: as reference, as an
  editing base, or rebuilt from scratch. Modified originals are fine.
- EA / Future Cop names, logos, and designs (incl. the X1-Alpha silhouette) may
  be used.
- Note third-party asset sources in `CREDITS.md` for provenance where known.

## Hard rules — FCOP maps (placement & alignment)

FCOP-derived arenas (la-cantina, urban-jungle, …) have a fixed source hierarchy.
Violating it reintroduces “left-shifted” lanes/turrets and empty pads.

1. **Visual truth (layout):** `docs/renders/fcop-viz/<map>/<map>-top.png` and the
   data behind it (`prep_viz.py` → `viz_data_<map>.json` from RE
   `actors.json` + `nets.json`). Same **0-based grid** as the sim map JSON
   (`x` = col, `y` = row/z). If sim features and that top-down disagree, the
   **viz/FCOP extract wins** — do not invent hand-BFS or A* lanes to green tests.
2. **Gameplay truth (runtime):** `packages/sim/maps/<map>.json` — heightfield,
   walls, spawns, bases, lanes, turret/outpost spots. Deterministic; lockstep
   reads only this. Derive it *from* FCOP/viz data; never freehand over the art.
3. **Mesh alignment (`meshMap.ts`):** place the `.glb` with
   `position.xz = logicCentre − glbBBoxCentre` (logic = bbox of map features /
   FCOP content). **Forbidden:** centre on `worldExtent/2` (grid centre) — the
   apron is asymmetric (~16 cells off on Mp). **Y:** keep authored heights
   (match heightfield; never force min-Y → 0). Same rule as
   `docs/renders/fcop-viz/build_map.py` (three.js: no Blender Y-flip).
4. **Do not bake spawns/lanes/turrets into the terrain `.glb` as sim authority.**
   Optional empties/helpers for art are fine; sim must keep JSON. Dual truth
   (GLB nodes + JSON) desyncs. Pads/buildings *in* the mesh are art only.
5. **Collision follows roads:** if FCOP Cnet / viz roads are correct and walls
   block them, open wall bits / soften heights along the road — do not bend the
   lane polyline away from the art to satisfy wall tests.
6. **Debug overlays:** frame on the **logic centre**, not the padded square
   grid (padding on +X makes content look “shifted left”).
7. **Import helpers:** `docs/renders/fcop-viz/prep_viz.py`,
   `tools/generators/importLaCantinaFromFcopViz.ts` (pattern for other maps).

## Workflow

- `PLAN.md` holds the open work and the backlog; check off tasks as completed.
  The finished and removed phases (0–14) are in `docs/plan-history.md` — a
  "PLAN.md Phase N" in a comment or a spec points there.
- New features and changed behaviour go through the spec workflow (below): a
  feature spec with acceptance criteria first, unless the owner says "just do
  it". Architectural decisions are ADRs in `docs/adrs/`.
- Atomic commits, imperative mood, one logical change each.
- A phase or a spec has a Definition of Done; do not start the next before it's met.
- New gameplay constants go in `packages/sim/src/balance.ts` — never inline.
- User-visible text goes through `src/i18n` in English and German
  (`docs/specs/ui.md` §6), never as a literal in a component.

### Visual co-debug (verification pins)

For placement/mesh/texture issues in a running client:

1. `bun run dev` + `bun run pin:serve`
2. Menu **Fly** (or `?play=1&cam=fly`) → aim center crosshair → **P** → type the
   problem → Enter (`Shift+P` also leaves the sim paused)
3. Agent: `/verify-pin` reads `docs/verification/pins/latest/` — `view.png`,
   `top.png` and `pin.json` (notes, nearby features, live entities, console tail)

The agent verifies its own fix rather than asking you to fly back:
`bun run pin:drive reshoot <id|latest>` restores arena/seed/tick and the recorded
camera pose, then writes a linked pin to compare against. `bun run pin:drive`
plus `bun run pin:cmd <verb>` lets it fly, spawn and pin unattended.

Pins are debug-only and must never reach the sim tick path. If a pin change moves
a golden hash, something leaked into the sim — that commit is wrong (hard rule 6).

See `docs/verification/pins/README.md`.

## Spec workflow profile

What the shared spec skills (`spec`, `spec-build`, `spec-check`, `spec-extract`, `spec-fix`, `qa`) need to know about this repository. They look the bold keys up by name.

- **Design spec** — the design documents in `docs/specs/`, which carry a `Status:` line in their head and no acceptance criteria: `architecture.md` (the sim / client / server split, the snapshot interface), `rules.md` (game rules), `netcode.spec.md` and `hosting.spec.md` (lockstep, relay, P2P, cost), `input.spec.md`, `camera.spec.md`, `ui.md` (the two UI worlds, languages), `assets.md`, and the ledgers against the original: `fcop-fidelity.md`, `fcop-fx.md`, `fcop-logic.md` with their evidence in `fcop-re/`. They are the source of truth; if code and spec disagree, raise it.
- **Spec index** — `docs/specs/README.md`.
- **Decisions** — an ADR `docs/adrs/NNN-<slug>.md` with the next free number (`docs/adrs/README.md`). A finding about how the original behaves is not an ADR: it is a row in `docs/specs/fcop-fidelity.md`.
- **Code map** — `packages/sim` (pure deterministic simulation, maps in `maps/`, balance in `src/balance.ts`, goldens in `test/goldens/`), `packages/client` (Three.js renderer `src/render/`, HUD `src/render/hud/`, Preact menu `src/menu/`, input `src/input/`, net `src/net/`, audio `src/audio/`, text `src/i18n/`, build config `src/build/`), `packages/server` (Cloudflare Worker, relay and lobby Durable Objects; `wrangler.toml` at the root), `tools/determinism` (replay CLI, cross-engine check, browser harnesses, smoke test, size budget, pins), `tools/generators` (authoring-time generators; `*.generated.ts` and the map JSON are their output and are not edited by hand), `tools/balance`.
- **Spec questions** — Which package(s)? Does it touch the sim, and if so do golden hashes move (then: `SIM_VERSION`, regenerated goldens, the reason)? Does the original do it — which `fcop-fidelity.md` row, or which platform exception of the owner's rule (ADR-005)? Solo, online, or both (anything both peers must agree on is sim state or match config)? Menu world or frame-loop world (`ui.md` §1)? New text in both languages? Front matter: `packages: [sim | client | server | tools]`, `sim-hashes: unchanged | move`.
- **AC subject** — "The sim …", "The client …", "The relay …".
- **Performance AC example** — "The built client's JavaScript stays under 1200 KB gzip (`bun run build && bun run budget`)".
- **Tests** — `bun test` runs everything under `packages/*/test` and `tools/*/test` (`<name>.test.ts`, `.test.tsx` for rendered menu screens): unit tests, the lockstep and lobby tests that wire real client and relay logic in-process, and the golden replays (per-tick hash sequences, also `bun run replay:verify`). `bun run replay:verify:browser` repeats the goldens in Chromium (V8) and Bun (JavaScriptCore). `bun run build && bun run smoke` boots the built client in headless Chromium. A red run of one test: `bun test packages/client/test/i18n.test.tsx -t "<test name>"`. Not automated (→ `manual:`): how it feels and looks (hover feel, difficulty curve, the owner's side-by-side look against the original), live two-network playtests, real phone or GPU hardware; the screenshot harnesses (`bun run verify:arenas` and relatives, verification pins) produce evidence for a human or an agent to look at, not a verdict.
- **CI-only checks** — none: all three CI jobs (`check`, `determinism`, `client`) run locally, the browser ones with a Chromium (`CHROMIUM_PATH` or `bun run browsers`).
- **Build check** — `bun run typecheck`; for a client change also `bun run build`.
- **Conventions** — the "Hard rules" sections above (determinism, renderer, FCOP maps) and "Workflow". Forbidden beyond them: a suppression or a skipped test (`.agents/gates.json` lists the patterns), a hand edit of generated output, a golden regenerated to make a test green. Done means: the `fast` gates green, and for a sim change the goldens handled as determinism rule 6 says.
- **Stopping points** — a new runtime dependency; a golden hash that moves when the spec said it would not; a change to the wire protocol or the replay format; code and a design spec disagreeing; a deviation from the original that is not a listed platform exception; a wider Content-Security-Policy or a raised size-budget limit; a test that would have to be disabled; a decision that needs an ADR; an AC that turns out to be wrong.
- **Sizing** — one session builds about one M task (~400 changed lines); anything larger is split into several specs.
- **Commits** — plain imperative English subject, no Conventional-Commits prefix, one logical change each (`Sound the Riot Shield's block on every call`); AC ids go at the end of the subject, `… (AC-02, AC-03)`. A sim change that moves hashes regenerates the goldens in the same commit and says why in the message.
- **Language** — English: specs, commit messages, code comments.
- **Branches** — changes reach `main` through PRs; feature branch `feat/<spec-name>` (a cloud session uses the branch it was given).

<!-- amigo-skills:begin spec-workflow -->
<!-- Managed by .agents/sync.mjs from amigo-labs/skills (agents-md/). Edit it there, not here. -->

## Spec-driven workflow

Features are built spec-driven: first a feature spec `docs/specs/<name>.md` with testable acceptance criteria, then the implementation with tests, then an independent acceptance check. The project specifics (design spec, where decisions go, code map, tests, commits) are in the **spec workflow profile** of this file; the skills read it.

The skills live in `.agents/skills/` (read by Codex, Gemini CLI, Copilot, Cursor, OpenCode and others) and are mirrored to `.claude/skills/` for Claude Code. They are vendored from [amigo-labs/skills](https://github.com/amigo-labs/skills): change them there and run `node .agents/sync.mjs`, never edit the copies here. Skills only this repository has live in `.agents/skills/` too and are mirrored the same way.

| Skill | Purpose |
| ----- | ------- |
| `spec <name>` | Write or revise a feature spec with acceptance criteria and a clarification pass |
| `spec-build <name>` | Implement a feature spec test-first, one commit series per AC block, independent verifier loop |
| `spec-check <name>` | Independent acceptance against a full gate run; only it sets `status: implemented` |
| `spec-extract` | Spec from existing code, or current-state analysis of an open spec |
| `spec-fix <bug>` | Bug fix: root cause, regression test that is red first, minimal fix |
| `qa` | Full gate run (`.agents/gates.json`, mirrors CI) |

An agent that cannot invoke skills by name reads `.agents/skills/<name>/SKILL.md` and follows it. At the start of a task, an agent without a session-start hook runs `node .agents/skills/qa/scripts/open-specs.mjs` to see the open feature specs.

Two kinds of spec live in `docs/specs/`:

| Kind | Status | Owns |
| ---- | ------ | ---- |
| Design spec (named in the profile) | `status: draft`, no acceptance criteria | Architecture, data model, the decisions |
| Feature spec `docs/specs/<name>.md` | `status: todo` / `implemented`, `## Acceptance criteria` | One feature: what it does, how we prove it |

A feature spec references the design-spec sections it builds on and never contradicts them. A feature that needs an architectural decision (cross-crate or cross-package boundary, file format, new dependency, public API shape) gets a decision where the profile says, in the same commit as the spec. The spec index (profile **Spec index**, default `docs/specs/README.md`) lists the feature specs: order, dependencies, done, and the backlog of gaps not yet written as specs.

### Triage

Classify every new input before touching code:

| Input | Approach |
| ----- | -------- |
| New feature or changed behavior ("I want …", "it should …") | Start `spec`, no code before the spec. If the user says "just do it", implement directly. |
| Request touches an existing feature spec | Revise that spec in `spec`'s revision mode, never create a second one |
| Unclear whether small change or feature | Exactly one question: "Capture as spec" / "Implement directly" |
| Bug fix | `spec-fix`: directly, always with a regression test that is red before the fix. If the fix changes specified behavior, revise the spec too. |
| Refactoring, tooling, docs, questions | Directly, no spec |
| "Carry on", "build X", "implement the spec" | `spec-build <name>` |
| "Is X done?", acceptance after manual implementation | `spec-check <name>` |
| Document existing behavior | `spec-extract <area>` |

Only `spec-check` sets a spec to `status: implemented` — never by hand.

### Keeping knowledge

Project knowledge belongs in the repository, not on one machine:

- **Pitfalls and non-obvious knowledge** → `## Gotchas` in this file. Only what cannot be read from code or git history; no noise.
- **Architecture decisions** → where the profile's **Decisions** entry says.
- **Feature-local decisions** → `## Decisions` of the feature spec, with the reason.
- **Progress of a feature** → `## Evidence` of the feature spec (there is no separate status file).
- **Never** into an agent's private memory (e.g. Claude Code auto memory): it stays on one machine.

### Quality gates

- **Run the `qa` skill before finishing any coding task** and report the result. The gate commands are in `.agents/gates.json`: `stop` (seconds: formatting, clippy on the changed crates — the Claude Code Stop hook runs it after every turn that changed code), `fast` (before every commit — the Claude Code commit gate refuses a commit while one is red; other agents run `node .agents/skills/qa/scripts/gates.mjs fast` before committing) and `full` (mirrors CI, `node .agents/skills/qa/scripts/gates.mjs full`).
- **Fix the cause, never lower the gates.** No suppressions (the list is `suppressions` in `.agents/gates.json`), no weakened, skipped or ignored tests. The Claude Code guard hook refuses new suppressions; a justified one is added by the user.
- **Don't loosen the gate configuration**: `.agents/gates.json`, `.agents/skills/qa/scripts/`, `.claude/settings.json` and `.claude/hooks/` change only on the user's explicit request.
- Where a gate names a `fix` command (formatting, lint autofix), that fix is allowed; everything else is fixed in the code. Where a gate has a `note`, follow it.
- `STOP_GATE=off` / `COMMIT_GATE=off` in the environment switch the Claude Code Stop hook / commit gate off, e.g. for a bulk migration — only on the user's request.

<!-- amigo-skills:end spec-workflow -->

## Gotchas

- **The sim's main entry holds no arena.** A script or a spawned harness that
  resolves an arena by id (`getMapById`, `simulateReplayHashes`) imports
  `@metropolis/sim/all-maps` first; `bun test` does it through the preload in
  `bunfig.toml`, which a process started from a test does not inherit (ADR-006).
- **`packages/client/src/main.ts` awaits the boot arena at its top.** Anything
  below that line runs after the page's `load` event may have fired: do not
  hang set-up on `load` or `DOMContentLoaded` there without checking
  `document.readyState` (the service worker's registration did).
- **One `vite preview` per checkout.** Vite refuses a second preview of the
  project, whatever its port, so `bun run smoke` goes red with "preview did not
  become ready" while a preview of your own is still running. Stop it first.
