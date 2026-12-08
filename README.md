# amigo-metropolis

Browser-based arena strategy-action game — a homage to the *Precinct
Assault* mode of Future Cop: L.A.P.D. (1998). One deterministic lockstep
simulation drives solo vs. AI and online 1v1. Title: **Metropolis**.

Read `AGENTS.md` (hard rules) and `docs/specs/` (source of truth, index in
`docs/specs/README.md`) before touching code. `PLAN.md` holds the open work;
the finished phases are in `docs/plan-history.md`, the decisions behind them in
`docs/adrs/`. New features start as a feature spec (`AGENTS.md`, "Spec-driven
workflow").

## Quickstart

```sh
bun install
bun test               # sim tests + golden replays (must pass before any commit)
bun run dev            # opens the original's front end (solo / HOST / JOIN).
                       #   Deep links skip it: ?warden=1-10 vs the AI;
                       #   ?online=<CODE> for 1v1 lockstep (see below); ?play or
                       #   ?debug boot the solo sandbox directly;
                       #   ?sandbox=1 adds the test bench (F2) — spawn any unit,
                       #   turret or console and swap weapons live, on any arena
                       #   ?lang=en|de forces the language (default: the
                       #   Preferences setting, else the browser's)
bun run build          # production bundle (installable PWA, offline solo)
bun run lint           # oxlint + oxfmt --check (bun run format to fix)
bun run typecheck      # tsc per package
bun run replay:verify  # re-simulate goldens against the current sim
bun run smoke          # boot the BUILT client in headless Chromium: menu, START
                       #   into a solo match, in-game menu, service worker
bun run budget         # size budget of the built client
```

CI (`.github/workflows/ci.yml`) runs three jobs: `check` (skills in sync, lint,
typecheck, tests, golden replays), `determinism` (the goldens in V8 and
JavaScriptCore) and `client` (build, smoke test, size budget). The same
commands are the quality gates in `.agents/gates.json`:

```sh
node .agents/skills/qa/scripts/gates.mjs fast   # before a commit
node .agents/skills/qa/scripts/gates.mjs full   # everything CI runs
```

`bun run replay:verify:browser` re-runs every golden in Chromium (V8) and in
Bun (JavaScriptCore) and asserts both engines reproduce the committed hash
sequences bit-exactly. CI runs it on every push (job `determinism`). It needs a
Chromium binary: `CHROMIUM_PATH` if set, else the one `bun run browsers`
installs (the pinned `playwright-core` revision).

## Layout

- `packages/sim` — pure deterministic simulation (zero deps, no DOM/Three/I/O)
- `packages/client` — Three.js renderer, input, interpolation, PWA shell
- `packages/server` — Cloudflare Worker + Durable Object relay (Phase 6)
- `tools/determinism` — replay record/verify CLI + cross-engine harness
- `tools/generators` — authoring-time generators (committed sin LUT, map JSON, and
  brand icons/backdrop from `assets/brand/` via `genBrand.py`)
- `docs/specs` — design specs and feature specs; `docs/adrs` — decisions
- `.agents` — agent skills (`skills/`, mirrored to `.claude/` and `.grok/`) and
  the quality gates (`gates.json`)

## Online 1v1 (Phase 6)

Deterministic lockstep over WebSocket: clients send inputs, the relay only
sequences and rebroadcasts them, and each client steps a tick once it holds
both players' inputs for it (3-tick input delay). The relay never simulates.

```sh
cd packages/server
bun run dev      # local relay (Worker + Durable Object) via wrangler dev
bun run build    # validate the Worker bundles (wrangler deploy --dry-run)
bun run deploy   # deploy the relay to Cloudflare (wrangler deploy)
```

Then open two tabs at `…/?online=ABCDE&relay=ws://localhost:8787` (same 5-char
code = same room). The room code seeds the match, so both peers build an
identical sim; only inputs cross the wire. `?relay=<wsBase>` points at the
relay (defaults to same-origin).

The relay's Cloudflare config is `wrangler.toml` at the **repo root** (its
`main` points into `packages/server`). It sits at the root so a **Workers
Builds** Git integration works with the default settings — deploy command
`npx wrangler deploy` from the workspace root — without a custom root directory
(wrangler won't auto-detect an app inside a Bun workspace root, so it needs the
config there). The `name` must match the Workers Builds project.

## One deploy, whole game (Cloudflare)

`wrangler deploy` publishes a **single Worker** that serves both the game and
the relay:

- a `[build]` step builds the client (`packages/client/dist`);
- `[assets]` serves that build as static files, with an SPA fallback to the app
  shell;
- `run_worker_first = ["/room/*"]` keeps the relay WebSocket routes on the
  Worker + Durable Object.

The production build carries its security headers with it
(`packages/client/src/build/securityHeaders.ts`): a Content-Security-Policy as a
`<meta>` in the built `index.html` (same-origin scripts only, no eval), and a
`_headers` file in the dist root that Cloudflare's asset layer applies to every
static response (no framing, `nosniff`, no referrer, HSTS, an immutable cache
for the hashed bundle). The dev server has neither. `bun run smoke` fails on any
CSP violation.

Because the client and relay share one origin, opening the deployed URL boots
the title screen and solo play immediately, and **online 1v1 works with
no extra host** — the client's relay URL defaults to `wss://<host>/room/<CODE>`.
Two players just open `…/?online=ABCDE` with the same 5-char code (or use the
menu's host/join). The whole thing runs offline in dev with `wrangler dev` from
`packages/server`.

The protocol is binary and shared with the replay format — one definition in
`packages/sim/src/protocol.ts`. The full lockstep contract (bit-identical
peers, desync detection within 30 ticks with both replays dumped, reconnect
fast-forward) is proven in-process by `packages/client/test/netLockstep.test.ts`,
which wires two `NetLockstep` clients through the real relay logic without a
browser or Workers runtime.

## Golden replays

`packages/sim/test/goldens/` holds scripted replays plus their expected
per-tick FNV-1a hash sequences; `bun test` re-simulates them. Any sim change
that alters hashes must bump `SIM_VERSION` and regenerate goldens in the same
commit (`bun tools/determinism/src/cli.ts record drive-01 packages/sim/test/goldens/golden-01-drive.mrep`)
with justification in the commit message.

## Licence

The project's own work is under the [MIT licence](LICENSE): the code in
`packages/` and `tools/`, the specs and documentation, and the project's own
and generated material that `CREDITS.md` does not place under another licence.

**The MIT licence does not cover everything in this repository.** Not under it:

- **Everything extracted or derived from Future Cop: L.A.P.D.** — the arena
  meshes and textures, the unit, prop and X1-Alpha models and animations, the
  sounds, voice lines, music and movies, the front end's and the HUD's bitmaps
  and fonts, and the map, logic and rule data rebuilt from the original's
  mission files. They remain the property of their owner, Electronic Arts; the
  licence in `LICENSE` grants no rights to them.
- **The names, logos and designs of Electronic Arts and Future Cop: L.A.P.D.**,
  the X1-Alpha's design included. They are their owner's trademarks and designs.
- **Third-party and separately licensed assets**, which keep their own
  licences: the in-house assets released as CC0, any CC-BY item, and the Saira
  SemiCondensed font (SIL OFL 1.1).

[`CREDITS.md`](CREDITS.md) lists each asset's provenance and licence; for a
file that is not the project's own code, it is the place to look before
reusing it.
