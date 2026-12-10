<p align="center">
  <img src="packages/client/public/icons/icon-192.png" width="128" height="128" alt="Metropolis app icon: a gold badge over a blue grid" />
</p>

# Metropolis

A browser arena strategy-action game: a spiritual successor to the *Precinct
Assault* mode of Future Cop: L.A.P.D. (1998). You pilot the X1-Alpha, capture
turrets and outposts, buy units and break the enemy base — solo against the Sky
Captain or online 1v1.

- **Runs in the browser.** TypeScript and Three.js (WebGL2), no plugin, no
  install. It is also an installable PWA; solo play works offline.
- **One deterministic simulation.** Solo and online run the same lockstep sim.
  Only inputs cross the wire, and every tick is hashed, so two peers either
  agree bit for bit or the desync is caught within 30 ticks.
- **Close to the original.** Arenas, units, rules, front end and controls are
  rebuilt from the original's data; `docs/specs/fcop-fidelity.md` is the ledger.
- **One deploy.** A single Cloudflare Worker serves the game and the relay.

Repository and package names use the codename `amigo-metropolis`.

## Play

```sh
bun install
bun run dev
```

The dev server opens the front end: pick an arena and press START, or press
ONLINE for a 1v1: enter a name, then create a game and pass its code on, or
type a friend's code. English and German are built in (EN / DE on
the menu, or `?lang=en|de`).

**Controls.** Keyboard or gamepad, tank-style as in the original: the hull
turns, the guns point where it points, the target lock does the aiming. A new
player starts on the "Keyboard (WASD)" preset:

| Move | Turn | Jink | Gun | Heavy | Special | Jump | Action | Change target | Map | Camera | Menu |
|---|---|---|---|---|---|---|---|---|---|---|---|
| W / S | A / D | Q / E | J | K | L | Space | F | R | M | C | Esc |

T transforms between walker and hover (as does Change target + Action held
together, the original's chord). The
original's keypad preset and its two gamepad presets are in PREFERENCES >
Controller Configuration, where every slot can be rebound. A phone or tablet
gets on-screen controls in a match — a stick for the four movement buttons
and a button for everything else (`?touch=1` forces them on, `?touch=0` off).
There is no mouse in a match (`docs/specs/input.spec.md`).

**Deep links** skip the menu:

| URL | What it opens |
|---|---|
| `?warden=1`…`10` | a solo match against the AI at that level |
| `?map=<id>` | that arena (`proving-ground`, `urban-jungle`, `hollywood-keys`, `venice-beach`, `la-cantina`, `bug-hunt`) |
| `?online=<CODE>` | online 1v1; the same 5-character code is the same room |
| `?relay=<wsBase>` | another relay than the page's own origin |
| `?play`, `?debug` | the solo sandbox directly |
| `?sandbox=1` | the test bench (F2): spawn any unit, turret or console, swap weapons live |
| `?play=1&cam=fly` | the free camera, for verification pins (below) |

## Develop

Read [`AGENTS.md`](AGENTS.md) first: it holds the hard rules (determinism,
renderer, map alignment) and the workflow. The specs in
[`docs/specs/`](docs/specs/README.md) are the source of truth; if code and a
spec disagree, raise it.

```sh
bun test                 # everything: unit tests, lockstep and lobby tests, golden replays
bun run lint             # oxlint + oxfmt --check (bun run format fixes formatting)
bun run typecheck        # tsc per package
bun run replay:verify    # re-simulate the golden replays against the current sim
bun run build            # production client (packages/client/dist)
bun run smoke            # boot the built client in headless Chromium
bun run budget           # size budget of the built client
```

The quality gates bundle these (`.agents/gates.json`), and CI runs the same
commands in three jobs — `check`, `determinism`, `client`:

```sh
node .agents/skills/qa/scripts/gates.mjs fast   # before a commit
node .agents/skills/qa/scripts/gates.mjs full   # everything CI runs
```

The browser jobs need a Chromium: `CHROMIUM_PATH` if set, else the one
`bun run browsers` installs. Only one `vite preview` can run per checkout, so
stop your own before `bun run smoke`.

### Layout

| Path | What lives there |
|---|---|
| `packages/sim` | the pure deterministic simulation: no DOM, no Three, no I/O. Maps in `maps/`, balance in `src/balance.ts`, goldens in `test/goldens/` |
| `packages/client` | Three.js renderer, HUD, Preact menu, input, net, audio, i18n, PWA shell |
| `packages/server` | the Cloudflare Worker: relay and lobby Durable Objects |
| `tools/determinism` | replay CLI, cross-engine check, smoke test, size budget, verification pins |
| `tools/generators` | authoring-time generators; `*.generated.ts`, the map JSON and the icons are their output and are not edited by hand |
| `tools/balance` | balance resolution against the original's data |
| `docs/specs`, `docs/adrs` | design and feature specs; architecture decisions |
| `.agents` | agent skills (mirrored to `.claude/` and `.grok/`) and the quality gates |

### Determinism and golden replays

The sim uses only IEEE-exact arithmetic, a seeded PRNG and its own tick
counter; `AGENTS.md` lists the rules. `packages/sim/test/goldens/` holds
scripted replays with their expected per-tick FNV-1a hash sequences, and
`bun test` re-simulates them. `bun run replay:verify:browser` repeats them in
Chromium (V8) and Bun (JavaScriptCore) and requires both engines to match.

A sim change that moves hashes bumps `SIM_VERSION` and regenerates the goldens
in the same commit, with the reason in the message:

```sh
bun tools/determinism/src/cli.ts record drive-01 packages/sim/test/goldens/golden-01-drive.mrep
```

### How work is done

New features start as a feature spec with testable acceptance criteria
(`docs/specs/<name>.md`), are built test-first and accepted by an independent
check; bug fixes start with a regression test that is red first. `PLAN.md`
holds the open work, `docs/plan-history.md` the finished phases. The details
are in `AGENTS.md`, "Spec-driven workflow".

For placement, mesh and texture problems there are verification pins: fly to
the spot, press P, describe the problem, and an agent reads the screenshots and
re-shoots the same camera pose after its fix
(`docs/verification/pins/README.md`).

## Online 1v1

Deterministic lockstep over WebSocket: each client sends its inputs, the relay
only sequences and rebroadcasts them, and a client steps a tick once it holds
both players' inputs for it (3-tick input delay). The relay never simulates.
The room code seeds the match, so both peers build the same sim.

```sh
cd packages/server
bun run dev      # local relay via wrangler dev
bun run build    # validate the Worker bundle (wrangler deploy --dry-run)
bun run deploy   # deploy to Cloudflare
```

Then open two tabs at `…/?online=ABCDE&relay=ws://localhost:8787`.

The wire protocol is binary and shared with the replay format
(`packages/sim/src/protocol.ts`). The lockstep contract — bit-identical peers,
desync detection with both replays dumped, reconnect fast-forward — is proven
in-process by `packages/client/test/netLockstep.test.ts`, which wires two
clients through the real relay logic. `docs/specs/netcode.spec.md` and
`docs/specs/hosting.spec.md` describe the design.

## Deploy

`wrangler deploy` from the repository root publishes one Worker
(`wrangler.toml`) that serves both the game and the relay:

- a `[build]` step builds the client;
- `[assets]` serves `packages/client/dist` as static files, with a fallback to
  the app shell;
- `/room/*`, `/lobby/*` and `/api/*` go to the Worker and its Durable Objects.

Client and relay share one origin, so the deployed URL boots straight into the
menu and online play needs no second host. The config sits at the root so that
Cloudflare's Workers Builds Git integration works with its default settings.

The production build carries its security headers
(`packages/client/src/build/securityHeaders.ts`): a Content-Security-Policy in
the built `index.html` (same-origin scripts only, no eval, no WASM) and a
`_headers` file for the asset layer. `bun run smoke` fails on any CSP
violation. Each arena's map data is loaded when it is picked, and its terrain
mesh ships gzip-packed (`docs/specs/lazy-maps.md`, `docs/specs/assets.md` §4).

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
