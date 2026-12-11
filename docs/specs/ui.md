# ui.md — Menu, HUD and overlay architecture

Status: v2 (PLAN.md Phase 14 wave 7: the original's front end)

## 0. One paragraph

The client has **two UI worlds, and they never mix**. The menu is an
application: the original's front-end screen, its dialogs, the lobby — it
renders declaratively with Preact and may allocate freely, because no sim is
being drawn while it is up. The HUD and the in-match overlays are part of the
frame loop's budget: raw DOM, written only when a value changes, zero
allocations per frame. The one in-match dialog, the original's in-game menu, is
a Preact island that the frame loop never calls (§1). Putting a diffing
renderer on the frame loop would trade a real frame-time guarantee for
convenience the menu already has.

## 1. The boundary

| | Menu world | Frame-loop world |
|---|---|---|
| Renders with | Preact (`.tsx`) | `document.createElement`, raw |
| Lives in | `src/menu/` | `src/render/hud/`, `src/*.ts` |
| Allocation | free | **zero per frame** |
| Update model | state → re-render | write-on-change |
| Active when | no match running | match running |

Frame-loop world, exhaustively: `render/hud/`, `touchControls.ts`,
`debug/sandboxPanel.ts`, `debug/pinModal.ts`, the net-status card, the
match-end card, the debug label, the fly crosshair, the fade cover and the
reticle.

**The in-game menu is a Preact island** (`menu/inGame.tsx`). Escape mounts it,
it renders only on its own input events, and closing it unmounts it; nothing in
it runs per frame and the frame loop never calls into it, so rule 1 of the
renderer is untouched. It is the original's dialog 0xa6 and it reuses the
menu's Audio and Controller dialogs, which is why it is not raw DOM: two copies
of the controls screen would drift.

**Forbidden, and why:**

- **No Preact inside the frame loop.** AGENTS.md renderer rule 1 is a hard
  budget; a scheduler that batches and diffs cannot promise it.
- **No react-three-fiber.** It would own the scene graph and allocate per
  frame, against renderer rules 1-3.
- **No canvas-owning UI framework** (Lightning.js and relatives). They render
  into their own WebGL context and would fight Three for it.
- **No `dangerouslySetInnerHTML`.** Lobby names are other players' text. JSX
  escapes children; that escape is the only thing standing between a lobby list
  and stored XSS.

## 2. How the HUD reads the sim

The renderer reads sim state **only** through snapshot functions
(`architecture.md` §3, renderer rule 4). The HUD is part of the renderer and is
bound by this — historically it was not, and that exception is retired.

Two buffers, both written once per tick:

- `writeSnapshot(state, out) → count` — per-entity, stride 10. Health bars and
  the radar come from here (`hpFrac`, `teamId`, `x`, `y`, `archetype`).
- `writeMatchSnapshot(state, out)` — per-match scalars that have no per-entity
  home: points per slot, unit counts, outpost ownership, respawn timer, avatar
  ammo, the lock, power-ups, winner, and the post-breach outro. (Capture/buy
  progress and core HP were listed here before they were actually written — they
  landed with `MATCH_SLOT_BUY_FRAC` / `MATCH_SLOT_CAPTURE_FRAC` /
  `MATCH_SLOT_CORE_FRAC`, stride 8 → 11. Core HP left with the core (SIM_VERSION
  32), capture progress with the capture timer (SIM_VERSION 34: a capture is
  instant) and buy progress with the purchase hold (SIM_VERSION 51: one unit per
  key press, the original's); the HUD's progress bar went with it, and a
  purchase is answered by its accept or refuse sound.)

Both are pure reads of sim state into caller-owned buffers. They never mutate
and are therefore invisible to `hashState` — adding a field to either cannot
move a golden hash. Adding a field to *sim state* can, and that is a different
change with a different rule (AGENTS.md hard rule 6).

### The debug text HUD is a separate, load-bearing thing

`globalThis.metropolisHud()` returns the HUD text lines. The e2e and
verification-pin harnesses assert against that string, so its format is a
contract, not a detail. It survives the graphical HUD as a hidden element and
**must not be reformatted** casually — a change there is a tooling change and
belongs in the same commit as the harness updates it forces.

### The in-match HUD is the original's layout, built from HTML

`render/hud/` lays Future Cop: L.A.P.D.'s Precinct Assault HUD out from the RE's
`hud.json` (`bun run gen:presentation`): the radar top left, the camera caption
under it, the armour gauge, the badge and the three weapon icons with their
magazine counts bottom left, the score and tanks/jets plates and the opponent's
row top right, the opponent's (or the Sky Captain's) gauge, badge and `L%02d`
level bottom right, the lock beam and reticle over the view. Its rules — what is
shown, where, in which colour, on which clock bit it blinks — are the original's
(`hudRules.ts`).

**Sharp at any size (owner decision).** The original draws all of it from
bitmaps at 640 x 480; scaled to a modern window those are coarse blocks. So the
HUD is built from HTML (`hudDom.ts`) and rasterised at the display's own pixels:

- **Text** — the scores, the tanks/jets counts, the magazine counts, the level
  and the camera caption — is DOM text in the cockpit face (Saira
  SemiCondensed, `ui/cockpit.css`) in the original's text colours, at the
  original's pens; the bitmap font 3 draws nothing any more (the results page and
  the map screen's "P" were its last).
- **Plates and gauges** are boxes: the half-alpha plates, the gauge's backing,
  its fill (the colour ramp under an edge-to-centre gradient, the two Gouraud
  quads) and its five ticks.
- **The badge** is Metropolis' own: a gold shield reading METRO / POLIS, pure
  HTML and CSS, in the place and size of the original's FUTURE COP badge.
- **The weapon icons and the lock reticle stay the original's bitmaps** (atlas
  page 11, the arena's reticle), drawn in whole display pixels per texel.
- **The radar** stays a canvas — it is redrawn every frame — backed by the
  display's pixels, so its tick, arrows and blips are as fine as the screen; its
  disc is the original's texture, smoothed.

Nothing here allocates in the frame loop: every colour, class and length string
is built at construction, a number is written digit by digit into text nodes
that exist from the start, and an element is written only when its value changes.

**Layout.** The original lays it out on a 640 x 480 screen. Metropolis scales that
by `s = min(width / 640, height / 480)`, the 4:3 box that fits, and anchors the
left half of the 640 space to the left edge and the right half to the right edge
(likewise top and bottom), so a wide window keeps the HUD's height and moves its
two columns out with the view instead of stretching it (`hudLayout.ts`). Each
corner's block is a group of elements placed in 640 units and scaled by `s`
about the corner it hangs on.

There is no centre crosshair (the original has none: the gun fires at the lock),
no objective ticker and no breach banner; those were Metropolis' own.

## 3. The front end: the original's

The owner's rule (PLAN.md Phase 14): only the original counts. The menu is
Future Cop's own front end, read from the RE repo's `extracted/frontend/`
(`screens.json`, `dialogs.json`, `ui_sounds.json`; every block cites the
decompiled C in `src/game/frontend/`) and imported unchanged by
`bun run gen:frontend` (`assets.md` §6). The ledger's "Front end" rows
(`fcop-fidelity.md` F1–F22) say what is adopted, refused and open.

### The screen

The original's is a 640 x 480 bitmap screen, composed by `frontend_first_frame`:
one **screen set** of four groups (main, left, right, radio), each its backdrop
at its origin, its extra, its panels, then its menus. Metropolis shows the same
set, groups, panels and menus (`menu/frontend/`), but **as a page of HTML that
fills the viewport** (owner's decision 2026-12-09: the 4:3 screen left black
bars on every other shape, so the menu is rebuilt in HTML). Nothing sits at the
original's pixel any more and the backdrops are not drawn:

- The page is the whole viewport measured in the 640 x 480 screen's pixels
  (`frontend/stage.ts` `pageLayout`): the scale that would fit that screen,
  with the room left over on the other axis laid out too. A grid
  (`frontend/Screen.tsx`, `menu.css`) puts the main group in a dossier on top —
  its buttons in the original's blocks on the left; the arena list and START
  on the right — and the left and
  right groups side by side under it. The grid is centred and at most 720 of
  those pixels wide (600 high): on a wide window the backdrop takes the sides
  and the controls are not stretched (owner, same day).
- A portrait viewport (narrower than 4:5) is 320 of those pixels wide and one
  column that fills it and does not scroll (owner, 2026-12-11: "on the phone
  I do not want to have to scroll"; until then it was a scrolling column): the
  tabs, the arena list as cards two abreast, START, the bottom groups, then
  the main buttons two abreast with the language switch in the cell after
  them. The panels
  share whatever height the page has. Where 320 pixels of width would leave
  the page lower than the column needs (`stage.ts` `TALL_MIN_H`, 540; 580 for
  the networked set with its two loadouts), the page is fitted by its height
  instead and is wider than 320.
- A viewport lower than 480 CSS pixels that is not portrait (a phone held
  sideways) is fitted by its width instead of shrunk to its height: the same
  grid at up to 1.5 times the screen's pixels, the page 480 of them high and
  scrolling under the viewport (owner, 2026-12-10: fitted by height an
  844 x 390 phone drew the buttons' text about 6 CSS pixels high). The dossier
  with the arena list and START is the first screenful.
- The dialogs and the movies keep the original's 640 x 480 shape on a stage
  scaled to fit and centred over the page; the page is dimmed under a dialog.

- **Two tabs** (owner's decision 2026-12-11, `menu-mode-tabs.md`) stand over
  the arena list: Single Player and Multiplayer. Exactly one is selected, the
  menu always opens on Single Player, and a tab press does nothing while a
  dialog, a movie, the intro or the loading screen is up.
- **Single Player:** the set `pa_1p` — the dossier (LOAD GAME, SAVE GAME,
  PREFERENCES, HELP; START), player 1's column (three weapon slots with rank arrows,
  the red walker, HARD / NORMAL / EASY), the Sky Captain (level 1-10 and its
  taunt) and the Precinct Assault map.
- **Multiplayer** (owner's decision 2026-12-11, in place of the ONLINE button
  and its dialog of 2026-12-10, themselves in place of the original's HOST
  GAME / JOIN GAME, their two dialogs and the networked set between them and
  the match): the same arena list and the player's column, PREFERENCES and
  HELP, and where the Sky Captain stands the **online panel**
  (`frontend/online.ts`, `Panels.tsx`); no START, LOAD GAME or SAVE GAME. The
  player gives a name — required, 15 characters, remembered — and then either
  creates a game, which shows a 5-character code to pass on and waits, or
  types the code of somebody else's and joins. Both use the peer-to-peer
  lobby (hosting.spec §5), private and without a password; a sold-out day
  (hosting.spec §6, asked when the tab is selected) greys the create button,
  joining still works. While a session is open the panel's status line says
  what it does, CANCEL is offered, and the arena list and the column take no
  press (the session was opened on those picks); CANCEL, Escape or the Single
  Player tab drop it. Once the two are linked each side is ready at once, the
  host's agreed config starts the match (netcode.spec §4, `netLobby.ts` with
  `autoReady`), and the loading screen follows directly: the arena, "Against
  <the other's name>", the controls and READY, which each player presses for
  themselves. The arena and the rules are those of the player whose code it
  is — the panel says so; the weapons are each player's own. Gone since
  2026-12-10: the connection type (the relay's room code stays reachable by
  `?online=`), the game's name, the password, the public list of games. The
  set `net_pa` and its lobby exchange stay in the model, tested, and are not
  entered from the screen.

Everything on it is the model in `menu/frontend/model.ts`, pure and tested
without a DOM: the panels' kinds (0 lights while held and fires on the release
over it, 4 is a radio button firing on the press), the hover/held/hidden/
disabled bits, the gate (BRIEFING disabled in PA, the film strip and COMPLETED
on a finished map, Bug Hunt once the first five are finished), the menus and
the one shared countdown (0x42 ms) that steps the animated strips, the loadout
arrows' skip rule, the chevrons, the level limit, and a won level's progress
(`frame_step_game`, 0x00409630). The config (picks, levels, loadouts) is kept in
localStorage (`menu/frontend/progress.ts`), and SAVE GAME / LOAD GAME are the
original's twenty named slots.

START shows the loading screen (below, "Animations") and then hands the deep
link to `main.ts`. There is no live arena behind the menu: the frame
loop draws nothing while it is up.

### The dialogs

The original's dialogs are native Win32 templates, so Metropolis rebuilds them
in HTML/CSS from those templates (`menu/win9x/`): every control at its
template rectangle, converted from dialog units with the dialog font's base
units as `MapDialogRect` does (`win9x/dlu.ts`), the modal frame, the caption bar
for WS_CAPTION, the client edge for WS_EX_CLIENTEDGE. **Not** the system's grey
3D look: by the owner's decision of 2026-12-06 the dialogs are drawn in the
front end's own colours (navy panels, the menu buttons' blue line, light text;
`win9x.css`), and the in-game menu dims the paused match instead of clearing
the screen to grey -- an exception to "only the original counts", alongside
the boot's `ea_logo` and `intro`, which are not played.
PREFERENCES → options (0x65), Controller Configuration → the controls screen
(0x71, both players), Select Default Profile → 0xa5, Audio → 0x98 (applied on
Ok), LOAD / SAVE GAME → 0xa3, ONLINE → Metropolis' one online dialog in the
host dialog's frame (0xa8; "Online" above).

### The pickers and the buttons (Metropolis' own)

By the owner's decision of 2026-12-06 the screen keeps the original's layout,
backdrop and behaviour but no longer draws its controls as 640 x 480 bitmaps,
which blur at a modern window's size. Three things are HTML in the dialogs'
colours instead:

- **The main group's buttons and read-outs** (`frontend/Screen.tsx`): every
  panel with a caption is a real `<button>` showing that caption as text. The
  browser's hover, focus and press light them.
- **The pickers** (`frontend/Panels.tsx`): the arena list instead of the map of
  Los Angeles (one row per map with the level reached, "Completed", the locked
  sixth, the closing movie's replay); each player's loadout column (portrait,
  difficulty, three weapon rows with the original's icon, the weapon's name
  and firing-rate / damage bars from the sim's catalogue); the Sky Captain's
  level with its taunt as text.
- **The keyboard**: the arrow keys walk the focus to the nearest button in that
  direction (the first press lands on START), Enter and Space fire it.

Nothing in them decides anything. A button fires the panel the original's
picture sat on (`model.ts` `activate`), so the gates, the sounds, the lobby's
messages and the saved config are the model's. The model's pointer walk
(`pointerMove` / `pointerButton`, the original's hit test) is kept and tested,
but since the page is no longer the original's geometry the client hands it
only the press that lands on no button: UI sound 3, and a ready side taking
its ready back.

### Platform exceptions on the screen

Only what does something in a browser is on the page (owner's decision
2026-12-09, `fcop-fidelity.md` F8, F11, F21). Not drawn, though the model
still knows their panels: QUIT (a tab has nothing to quit to), the PRECINCT
ASSAULT / CRIME WAR and 1 PLAYER / 2 PLAYER buttons with their read-outs
(Metropolis has one mode and no local second player, so neither is a choice)
and NEW GAME (it only reset picks that are each one press away).

In the page's bottom-right corner, small links:
Install (the PWA, once the browser offers it) and, on localhost only, Fly and
Sandbox. The options dialog holds only what means something in a browser
(owner's decision 2026-12-06; the template's Display Mode, Texture Coloring,
Processor Select and 3DFX rows are gone rather than greyed): a Display group
with FullScreen, HD textures and Bloom, the Controller Configuration and Audio
buttons, and the "Game rules: extra weapons" group: the owner's five
extra-weapon switches (`fcop-fidelity.md` F23) -- Riot Shield, K-9 Drone,
Grenade Launcher, Fusion Torpedo, Plasma Flare -- all off by default, the
original's Precinct Assault. Each on lets the loadout arrows land on its
entry, the original's skip rule otherwise. Solo they are kept with the front
end's config; in the networked lobby they are the host's, sent to the joiner,
whose boxes show them greyed.
The host and join dialogs open with the Internet lobby already chosen (the
only provider there is), with the lobby's password and listing and the room
code. The profile dialog has a fourth preset, "Keyboard (WASD)"
(`input/bindings.ts`), beside the original's three, and it is the
default. Interface text is English or German (§6).

### Movies

The original's movies (`menu/frontend/movie.ts`; RE `docs/formats/movies.md`,
`fcop-fidelity.md` F10), all 27 re-encoded by `gen:movies` to AV1 + AAC in MP4
under `/movies/` at their own size and 30 fps. One `<video>` over everything on
the 640 x 480 stage, stretched to the rectangle the original's call pushes:

- **at boot:** none. The original plays `ea_logo` and then `intro`
  (game_main); Metropolis plays its own intro instead ("Animations"; owner's
  decisions 2026-12-06 for the logo, 2026-12-09 for the intro — both files
  stay imported, they are only never played);
- **HELP:** not `multibrf` (512 x 288, coarse, spoken in English only) but
  Metropolis' own briefing ("Animations", owner's decision 2026-12-09; the
  file stays imported). **BRIEFING** the row's briefing in the 512 x 288 box
  at (64, 30), (60, 30) in fullscreen (disabled in PA);
- **the film strip:** the row's `po_*` full width, on black;
- **a won round that finishes a map** (`frame_step_game`'s finished arm): the
  map's `po_*` after the results page, whichever key left it, before the next
  round or the front end.

Played once, at the Movies slider's level (0 silent, else
`-(10000 - 10000 * level / 127) / 6` hundredths of a dB). Space skips; with the
front end up any mouse button, pressed or released, skips and reaches no panel;
with it down (the boot's first, the finished map's) a left press. The front end
is frozen under a movie and drawn again after it; 200 ms in, the UI sound is
cut. **Platform:** a movie the browser cannot show -- offline (the service
worker never caches `/movies/`), a 404, no AV1 decoder (Safari before A17 Pro /
M3) -- is no movie: the film strip answers with slot 3 as before the import,
the finished map goes straight on. A browser that will not
start one with sound plays it muted.

### Animations (Metropolis' own)

Three places where the original has a movie or a bitmap show an animation of
Metropolis' own instead (owner's decision 2026-12-09; `frontend/Scenes.tsx`,
`scenes.css`). They are HTML and CSS keyframes, fill the viewport, and every
word is a message key in both languages (§6):

- **The intro**, at boot: the city's grid draws in, a red and a blue line
  close on each other along the horizon, the METRO / POLIS badge lands where
  they meet and the title is spelled out; after 3.8 s it lifts off the front
  end. Any key or press ends it and does nothing else. Once per browser
  session (so not again after every match); not at all with `?intro=0` or
  under `prefers-reduced-motion`.
- **The loading screen**, on START: "Deploying to" and the arena's name, a
  sweeping radar with red, blue and neutral blips, the bar with its percentage
  (the original's `progress * 200 / 1024`, timed over 2.4 s) and one of six
  tips about the rules, drawn at random.
  Under the tip it shows **player 1's keys** (owner's decision 2026-12-10,
  `frontend/KeyLegend.tsx`, `input/keyLegend.ts`): the stored bindings drawn as
  the keys sit on a keyboard -- the letter block with Escape, the arrow keys
  and the keypad when one of theirs is bound -- each bound key with what it
  does, the three weapons in gold, unbound keys dimmed, the fixed keys (Escape,
  T) included, the rows staggered as a keyboard's are; a joystick's bindings
  on a drawing of a two-stick gamepad (`frontend/PadLegend.tsx`), each bound
  control named. The start **waits
  under the full bar**: solo for CONTINUE, networked for READY, which each
  peer presses for itself (the button, Enter or Space on it, or a pad's
  button). The lockstep steps no tick until both peers are in the match, so
  the first one in waits there under "Waiting for opponent" and nothing new
  crosses the wire. An arena that cannot be loaded says so at once.
  The legend is hidden on a viewport under 420 CSS pixels high.
- **The HELP briefing**: six pages -- the goal, points, buying, outposts and
  heavy units, defending, the walker's controls -- each a looping top-down
  diagram (the two bases, the road, tanks, turrets, the walker) over a title
  and a paragraph. Back / Next / Close, the arrow keys and Escape; laid out on
  the page rather than the stage so it stays readable on a portrait screen.
  What it says is `rules.md` §1, §3 and §5; a rule that changes there changes
  here.

### UI sounds

The nine slots of `ui_sounds.json` on the original's call sites
(`menu/frontend/uiSound.ts`): every fired panel plays slot 0 before its
callback, START slot 1, the level chevrons 2, a refused or empty press 3, the
difficulty chevrons 4, a loadout arrow 5 (8 when nothing else is allowed).
PlaySound is one sound at a time, so a new one cuts the last; there is no back
sound.

### Colours and names

Red and blue are **team colours**. They are the original's sides: side 1 red,
side 2 blue (its radar markers 0x31 / 0x32 and HUD text colours 1 / 3). A
Metropolis team takes the side of the base it stands on, which is a property of
the arena (`render/sides.ts`): team 0 is red on five arenas and blue on La
Cantina. What a player reads names things as the original does: the
**X1-Alpha**, the **tank**, the **jet**, the **Dreadnought**, the **Flying
Fortress**, the **Sky Captain**. The code's identifiers keep the older names
(`RUNNER`, `GUARDIAN`, `JUGGERNAUT`, `FORTRESS`, `WARDEN`, `AVATAR`; rules.md
opens with the map).

## 4. Input: the mouse

The original's front end is mouse-driven and so is this one: a pointer move
walks every panel (hover), a press and a release act on the panel under them,
and that is all. The keyboard and gamepad navigation layer the invented menu
had (`ui/navFocus.ts`) is gone. Dialogs take the keyboard as Windows dialogs
do (Tab between controls, Enter on a focused button); the controls screen's
keyboard hook writes every key into the selected field.

In a match, Escape opens the in-game menu (Resume Game, Abort Game, Audio,
Controller). Its procedure ignores IDCANCEL, so Escape does not close it. Solo
the sim stops under it; online the lockstep runs on (`fcop-fidelity.md` F16).

## 5. Deep links stay authoritative

`?play=`, `?warden=`, `?online=`, `?p2p=`, `?map=`, `?gun=&heavy=&special=`,
`?cam=fly`, `?sandbox=`, `?debug=` bypass the menu entirely (`main.ts`
`explicitMode`). The menu's job is to *produce* such a query and hand it to
`main.ts`; it is never the only way to reach a mode. The mapping lives in
`menu/routing.ts` as pure functions, unit-tested without a DOM — keep it that
way, because it is what the test harnesses drive.

### The map screen

The Map Key's screen (`render/mapScreen.ts`, `render/hud/mapOverlay.ts`,
`fcop-fidelity.md` V4) is the original's: the terrain from straight above,
the arrows and the rings on a canvas. By the owner's decision of 2026-12-09
it carries HTML too:

- the "P" over an X1 is DOM text in the cockpit face, at the original's pen;
- a bar over the map — Metropolis' own, the original draws nothing there —
  with two buttons, **Centre on me** (the Action key's re-centring) and
  **Back to the game** (the Map Key), and a line saying that the movement keys
  pan. It sits at the top between the radar and the scores, and under them on
  a narrow view. The keys still do the same.

Frame-loop world: the bar is built with the HUD and shown or hidden when the
screen opens or closes; a label is moved only when its pen moves.

### The results page

When the sim freezes on a winner the results page opens
(`render/results/resultsPage.ts`, `fcop-fidelity.md` V7): the original's page —
the two heads in their sides' colours, the level, the eleven columns of
figures, the green bar — each line where the original puts it on its
640 x 480 screen and in its colour, scaled to the HUD's 4:3 box. By the
owner's decision of 2026-12-09 it is HTML, not the bitmap font on a canvas:
DOM text in the cockpit face, sharp at any size and in the player's language
(the unit names stay), and instead of the footer's "press the MAP key to play
again or the CAMERA key to quit" the bar carries buttons: **Play again** (or
**Next level** after a solo win) and **Back to menu**; online only the latter.
The Map Key and the Camera Key still do the same. Frame-loop world: built once
when it opens, and a frame writes only the level's blink when it flips.

## 6. Languages: English and German

The interface speaks English and German (owner's request, 2026-12). The setting
is a switch on the front end itself, under the main buttons (owner's decision
2026-12-09; it was a list in PREFERENCES before): one button per language, EN
and DE, the current one lit; a press switches at once. Until a player presses
it the language is the first of the browser's languages the game speaks, else
English. The choice is stored client-side like the graphics and audio settings
(`metropolis.locale.v1`). `?lang=en|de`
forces a language for one page load without storing it.

The text has two sources and so two tables (`src/i18n/messages.ts`):

- **Metropolis' own strings** by key, `t("net.lost")`. Both languages hold every
  key; `test/i18n.test.tsx` checks that and that their `{placeholders}` match.
- **The original's strings**, which the generators import in English as data
  (dialog templates, front-end captions, action and camera names), through
  `original("Resume Game")`: English is the text itself, German a table keyed
  by it. The same test walks the generated data and fails on a shown string
  that is neither translated nor listed as kept.

**Kept as they are:** the original's proper nouns — Precinct Assault, Sky
Captain and his lines, the weapons, the arenas, the gamepad products — and the
key names inside a binding ("Keyboard: NumPad8", the original's formatter).
**Not translated:** the tooling surfaces (the debug text HUD of §2, the sandbox
bench, the verification pins).

The two UI worlds of §1 use the language differently:

- The menu calls `t()` / `original()` while it renders. The switch sets the
  language and re-renders the page.
- The frame-loop world resolves text **once**: when an element is built (the
  camera caption maps the seven names at construction) or when a status
  changes (the net-status card). Nothing looks a string up per frame. The
  language cannot change during a match — the in-game menu has no language
  switch — so what a HUD resolved at its construction holds for its life.

The module-level language is English until `initLocale()` runs at boot
(`main.ts`); `bun test` never calls it, so every pure render in the tests is
English on any machine.
