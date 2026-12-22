---
status: implemented
created: 2026-12-11
size: M
design: [ui.md §1 (menu world), ui.md §3 (the screen, Solo, Online), ui.md §6 (languages), hosting.spec.md §5 (peer-to-peer lobby), hosting.spec.md §6 (budget)]
packages: [client]
sim-hashes: unchanged
---

# Menu mode tabs: Single Player and Multiplayer

## Context

The front end is one screen for the solo match with a button, ONLINE, that
opens a dialog for a match over the internet (`ui.md` §3, owner's decision
2026-12-10). On a phone the dialog is a 640 x 480 window scaled into a portrait
screen, and what a networked match takes from the main screen — the arena and
the player's weapons — is not visible while it is up.

The owner decided (2026-12-11) that the main screen gets two tabs, Single
Player and Multiplayer, and that the Multiplayer tab is a page of its own:
the arena list, the player's loadout and, where the Sky Captain stands in
Single Player, an online panel with what the dialog held. The ONLINE button
and its dialog go. The menu always opens on Single Player.

The session underneath is unchanged: the private peer-to-peer lobby of
`hosting.spec.md` §5, the lobby exchange of `netLobby.ts` with both sides
ready as soon as they are linked, the loading screen with each player's READY.
This is the lobby's dress only, already a platform exception (ADR-005,
`fcop-fidelity.md` F9); the ledger row and `ui.md` §3 are brought up to date
with the build.

Terms used below:

- **tab** — one of the two buttons at the top of the main screen; exactly one
  is **selected**, and the selected tab decides what the screen shows.
- **online panel** — the panel on the Multiplayer tab with the player-name
  field, the create button, the code field, the join button and the status
  line.
- **lobby code** — the 5 characters that name a peer-to-peer lobby; the
  invitation one player passes to the other. A typed code is **valid** when,
  trimmed and upper-cased, it is exactly 5 characters of A–Z and 0–9.
- **session** — a peer-to-peer lobby this client has opened by creating a game
  or joining one. It ends in one of three ways: it **starts** (the two are
  linked and the host's match config has arrived — the loading screen
  follows), it **fails** (the lobby reports a failure, or the other player
  leaves before the start), or it is **closed** by this player. While one
  exists the online panel is **busy**.
- **the page is free** — no dialog, movie, intro or loading screen is up.
- "Player 1's loadout" is the local player's weapons and difficulty column,
  whichever side of the match they end up on.

## Scope

### In scope

- Two tabs on the main screen, in both layouts (grid and portrait column).
- The Multiplayer tab's page with the online panel.
- Removing the ONLINE button and the ONLINE dialog.
- `ui.md` §3 and `fcop-fidelity.md` F9 updated to say so.

### Out of scope

- The lobby, its transport, the wire protocol, the loading screen — because
  only the way into a session changes.
- A public list of games, passwords, the relay's (not the lobby's) code on
  the screen —
  because the owner removed them on 2026-12-10 and did not ask for them back.
- Remembering the last selected tab — because the owner chose "always Single
  Player".
- The `?online=` deep link — because it bypasses the menu and stays as it is.
- The model's networked set `net_pa` — because it stays in the model, tested
  and not entered from the screen, as since 2026-12-10.
- Local two-player play — because Metropolis has none (splitscreen was removed
  by the owner).

## Acceptance criteria

- [x] AC-01 (always): The client's main screen shows two tabs, reading
      "Single Player" and "Multiplayer" in English and "Einzelspieler" and
      "Mehrspieler" in German, of which exactly one is marked selected
      (`aria-selected="true"`); when the menu opens, it is Single Player.
- [x] AC-02 (state): While Single Player is selected, the client shows the
      arena list, START, player 1's loadout, the Sky Captain's level, LOAD
      GAME, SAVE GAME, PREFERENCES, HELP and the language switch, and shows
      neither an ONLINE button nor the online panel.
- [x] AC-03 (state): While Multiplayer is selected, the client shows the arena
      list, player 1's loadout, the online panel, PREFERENCES, HELP and the
      language switch, and shows none of START, the Sky Captain's level, LOAD
      GAME and SAVE GAME (they act on the solo match and its progress only).
- [x] AC-04 (event): When a tab that is not selected is pressed while the
      page is free, then the client selects it and keeps the picked arena and
      the loadout unchanged; while the page is not free a tab press does
      nothing.
- [x] AC-05 (state): While the player-name field is empty or only spaces, the
      client disables the create and the join button and the status line asks
      for a name; the field is pre-filled with the name last stored on this
      device and takes at most 15 characters. While the code field is empty
      the join button is disabled.
- [x] AC-06 (event): When the create button is pressed with a name given, then
      the client stores the trimmed name on this device, opens a session as
      the host of a private peer-to-peer lobby under a freshly drawn lobby
      code, shows that code in the panel, and the create button reads "Copy
      Code" for as long as that session exists.
- [x] AC-07 (event): When the join button is pressed with a name and a valid
      code, then the client stores the trimmed name on this device and opens
      a session joining the lobby of that code.
- [x] AC-08 (error): If the join button is pressed with a code that is not
      valid, then the client opens no session and the status line asks for
      the 5-character code.
- [x] AC-09 (error): If the budget endpoint (`/api/budget`, asked each time
      Multiplayer is selected) answers `available: false`, then the client
      disables the create button and the status line says the day is sold
      out; the join button is not affected.
- [x] AC-10 (state): While the online panel is busy, the client shows the
      lobby's latest status text in the status line ("Connecting to
      opponent…" once the two are linked), shows a cancel button in the panel,
      disables the name field, the join button and the code field, and the
      arena list and the loadout take no press, key or focus and are drawn
      dimmed.
- [x] AC-11 (event): When the session starts, then the client shows the
      loading screen for the arena of the host's match config, with the other
      player's name on it, and READY once the arena is loaded.
- [x] AC-12 (error): If the session fails, then the online panel stops being
      busy, the own-code field is empty, the create button reads "Create
      Game" again, the status line shows the lobby's failure text (or "The
      other player has dissconnected.", the original's own spelling, where the other player left), and a new
      session can be opened.
- [x] AC-13 (event): When, while the online panel is busy and the page is
      free, the cancel button is pressed, or the Single Player tab is
      pressed, or Escape is pressed, then the client closes the session, the
      panel stops being busy as in AC-12 with an empty status line, and the
      Single Player press also selects that tab.
- [x] AC-17 (always): The online panel shows a note that the arena and the
      rules are those of the player who created the game.
- [x] AC-14 (always): Every text the tabs and the online panel show comes from
      the message table in English and German; the other player's name and
      the typed name and code are rendered as text, never as markup.
- [x] AC-15 (state): While the viewport is
      portrait, the main screen with either tab selected — the online panel
      idle and busy as a host — fits the page without scrolling, in German
      and English, at 412x820, 390x664, 375x550 and 320x480.
- [x] AC-16 (always): The built client's JavaScript stays under 1200 KB gzip
      (`bun run build && bun run budget`).

## Technical notes

- The tabs sit above the arena list (portrait: the first row of the column;
  grid: the top of the dossier's right half, above the arena list).
- The online panel is part of the menu world (`ui.md` §1) and of the page,
  not of the 640 x 480 stage. The screen is rendered to a string in
  `bun test`, so the panel is a pure function of the menu's state like the
  rest of the screen: the name, the typed code, the own code, the status, the
  busy and the sold-out bit live in the menu's state.
- The portrait page's least heights (`stage.ts` `TALL_MIN_H`) are re-measured
  for both tabs.

## Edge cases

| Scenario | Expected behavior |
| -------- | ----------------- |
| Multiplayer selected, a session waiting, the player presses PREFERENCES | The dialog opens over the page; the session keeps waiting; a link arriving meanwhile closes the dialog and shows the loading screen |
| The player types a lower-case code | It is shown upper-case and joined as such |
| The budget endpoint cannot be reached | Create stays enabled (as the dialog did); the lobby's own failure is reported by the status line |
| The arena of the agreed match cannot be loaded | The loading screen's existing failure box; back on the menu the panel is not busy |
| The menu is shown again after a match | Single Player is selected, the panel is not busy and shows no code |
| A failure or the start arrives while PREFERENCES or HELP is open over a busy panel | AC-12 or AC-11 applies at once; a start closes the dialog |
| Escape closes a dialog that is open over a busy panel | Only the dialog closes (the page was not free); the session goes on |
| Cancel and the start arrive in the same frame | Whichever the client handles first wins; a closed session never shows the loading screen |
| A created game that nobody joins | It waits until the player cancels or the lobby itself fails (hosting.spec §5 owns its lifetime) |
| Copy pressed where the clipboard is not available | Nothing happens; the code stays readable and selectable in its field, which is why no error is shown |
| The menu is dismissed (match starts) while a session object exists | The session is handed to the match as before, not closed |
| Language switched while the panel is busy | The session keeps running; the panel's labels change; the status line keeps the text it was given until the session's next status |

## Assumptions

| Assumption | Reason | Risk |
| ---------- | ------ | ---- |
| Escape drops a busy session on the Multiplayer tab | Escape closed the ONLINE dialog and dropped its session | Low |
| The joiner's panel does not show the host's arena before the loading screen | The lobby names the arena only with the start; the note of AC-17 says whose arena counts, and the loading screen names it | Low |
| An unreachable budget endpoint leaves create enabled | The server refuses a lobby it has no budget for, and that refusal is a session failure (AC-12) | Low |
| M is the right size | The session logic, the texts and the lobby exist; this moves them from a dialog to the page | Medium: split the doc updates off if it grows |
| The tab labels are Metropolis' own text, translated | They are not in the original; `ui.md` §6 translates Metropolis' own text | None |

## Open questions

<!-- One bullet per open question; empty means: everything settled, spec-build may start -->

## Summary

> Completed: 2026-12-21

- The main screen has two tabs, Single Player and Multiplayer, in the grid and
  in the portrait column; the menu opens on Single Player, and the picked arena
  and loadout stay across them.
- The Multiplayer tab shows the online panel (`frontend/online.ts`,
  `Panels.tsx`) where the Sky Captain stands: name, create with a code to copy,
  join by code, a status line and cancel. The ONLINE button and its dialog are
  gone.
- The session underneath is unchanged: the private peer-to-peer lobby, then the
  loading screen on the host's arena with each player's READY.
- `bun run smoke` measures the portrait page at four sizes in both languages
  (`smokeLayout.ts`) and plays two menus against each other over the real
  `LobbyLogic` and WebRTC (`smokeOnline.ts`).

## Evidence

| AC    | Test | Status | Commit |
| ----- | ---- | ------ | ------ |
| AC-01 | `menuScreens.test.tsx` "AC-01: two tabs, Single Player selected when the menu opens" | verified | 02fcd98 |
| AC-02 | `menuScreens.test.tsx` "AC-02: Single Player is the solo screen, without ONLINE and without the online panel" | verified | 02fcd98 |
| AC-03 | `menuScreens.test.tsx` "AC-03: Multiplayer is the arena, the loadout and the online panel" | verified | 02fcd98 |
| AC-04 | `menuOnline.test.ts` "AC-04: a tab press selects the tab while the page is free, and does nothing otherwise"; `bun run smoke` "online:" (`smokeOnline.ts`) | verified | 008c56d |
| AC-05 | `menuOnline.test.ts` "AC-05: without a name neither button works and the status line asks for one", "the name takes 15 characters and the code 5, upper-cased"; `menuScreens.test.tsx` "AC-05: the name field, pre-filled and 15 long; no name, no create and no join" | verified | 008c56d |
| AC-06 | `menuOnline.test.ts` "AC-06: create stores the name, hosts a private lobby under a fresh code and shows it"; `menuScreens.test.tsx` "AC-06: a game of one's own shows its code, and create reads Copy Code" | verified | 008c56d |
| AC-07 | `menuOnline.test.ts` "AC-07: join with a valid code stores the name and joins that lobby" | verified | 008c56d |
| AC-08 | `menuOnline.test.ts` "AC-08: a code that is not valid opens no session and the status line asks for it" | verified | 008c56d |
| AC-09 | `menuOnline.test.ts` "AC-09: sold out greys create and says so; join is not affected"; `menuScreens.test.tsx` "AC-09: sold out greys create and says so"; `bun run smoke` "online:" (`smokeOnline.ts`) | verified | 008c56d |
| AC-10 | `menuOnline.test.ts` "AC-10: the status line follows the lobby; linked reads Connecting to opponent"; `menuScreens.test.tsx` "AC-10: busy shows the status and CANCEL, locks the fields and makes the picks inert"; `bun run smoke` "online:" (`smokeOnline.ts`) | verified | 008c56d |
| AC-11 | `menuOnline.test.ts` "AC-11: a started session is handed on, open, and the panel is idle again"; `bun run smoke` "online:" (`smokeOnline.ts`) | verified | 008c56d |
| AC-12 | `menuOnline.test.ts` "AC-12: a failure or the other player leaving frees the panel and says what happened" | verified | 008c56d |
| AC-13 | `menuOnline.test.ts` "AC-13: cancel closes the session and leaves an idle panel with an empty status line", "AC-13: Single Player and Escape close a busy session, but not from under a dialog" | verified | 008c56d |
| AC-14 | `menuOnline.test.ts` "AC-14: the panel's own lines are in the player's language"; `menuScreens.test.tsx` "AC-14, AC-17: German throughout; typed text is text; whose arena counts"; `i18n.test.tsx` (both tables hold the same keys) | verified | 02fcd98 |
| AC-15 | `bun run smoke` "layout: both tabs, idle and hosting, fit every portrait size in both languages" (`smokeLayout.ts`) | verified | 02fcd98 |
| AC-16 | `bun run build && bun run budget` | verified | 02fcd98 |
| AC-17 | `menuScreens.test.tsx` "AC-14, AC-17: German throughout; typed text is text; whose arena counts" | verified | 02fcd98 |

## Decisions

- 2026-12-11, owner: the Multiplayer tab is a page of its own with the online
  panel on it; the ONLINE dialog goes — because the dialog hid the arena and
  the weapons a session is opened on and is small on a phone.
- 2026-12-11, build: the panel's logic is `frontend/online.ts` (`OnlinePanel`,
  `pressTab`, `pressEscape`), free of the DOM and the network, so every AC
  but the layout's is a `bun test`; `index.ts` only wires it. The dialog's
  file `dialogs/NetDialogs.tsx` and the keys `panel.online` / `net.online`
  are removed with it.
- 2026-12-11, build: the wiring of AC-11 in `index.ts` (the loading screen
  after a start) and the budget fetch have no unit test — `runMenu` needs a
  DOM; they were exercised in headless Chromium against the dev server
  (create, status, CANCEL, Escape) and by `bun run smoke` for the solo path.
- 2026-12-11, build: a field's text is 16 CSS pixels on the glass
  (`--fe-s`), because a phone's browser zooms into a field with smaller text.
- 2026-12-11, build: the portrait page's least height went from 510 to 540
  for the tab row; 580 for the networked set stays.
- 2026-12-11, build: dismissing the menu closes a session that is still
  waiting; a started one was handed to the match before.
- 2026-12-11, owner: the menu always opens on Single Player — chosen over
  "remember the last tab" when asked; no reason given.
- 2026-12-21, build: AC-12 quoted the text without the original's typo, which
  the client keeps on purpose (`fcop-fidelity.md` F9); the AC now quotes it.
- 2026-12-21, build: the wiring in `index.ts` named below 2026-12-11 is no
  longer untested: `bun run smoke` plays two menus against each other over the
  real `LobbyLogic` and WebRTC (`smokeOnline.ts`).
- 2026-12-21, build: AC-15 is no longer a manual check — the smoke test has a
  browser, so it measures the page at the four sizes in both languages; the
  wording of what must hold is unchanged.
