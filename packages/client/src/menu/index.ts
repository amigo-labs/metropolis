// The original's front end (PLAN.md Phase 14, wave 7; docs/specs/ui.md).
//
// A stranger opens the bare URL and sees Future Cop's own screen: the
// Precinct Assault map, NEW GAME ... QUIT, the loadout column, the Sky
// Captain's level and taunt, START. Deep links (?warden=4, ?online=CODE,
// ?play, ?debug) skip it entirely, so shareable URLs and the test harnesses
// are untouched (main.ts `explicitMode`).
//
// runMenu owns the state: the screen model (frontend/model.ts, pure), the
// dialog on top and the loading screen. The mouse drives it as it drives the
// original -- there is no keyboard or gamepad navigation layer. A START emits a
// MenuChoice through opts.onChoice once the loading screen's bar is full;
// main.ts starts the mode in-process and pushState()s its deep link.

import type { Loadout } from "@metropolis/sim";
import { type ComponentChildren, h, render } from "preact";
import type { AudioEngine } from "../audio/engine";
import { getLocale, saveLocalePref, setLocale, t } from "../i18n/locale";
import { type Binding, JOY_BUTTON_MAX } from "../input/bindings";
import { loadControls } from "../input/controlsStore";
import { firstJoyControl, firstPad } from "../input/gamepad";
import type { TexPref } from "../render/texVariants";
import "../ui/cockpit.css";
import "./menu.css";
import "./scenes.css";
import { App } from "./App";
import { HostDialog, JoinDialog } from "./dialogs/NetDialogs";
import { type GameRules, OptionsDialog } from "./dialogs/OptionsDialog";
import { SaveLoadDialog } from "./dialogs/SaveLoadDialog";
import { FE_PA_MAPS } from "./frontend/frontendData.generated";
import {
  activate,
  allowedEntries,
  createScreen,
  enterSet,
  type FeAction,
  type FeResult,
  loadoutOfEntries,
  pointerButton,
  SND_CLICK,
  rowOfMap,
  SND_REFUSED,
  tickMenus,
} from "./frontend/model";
import {
  MOVIE_BOX_FULL,
  type MovieBox,
  type MovieEnd,
  type MoviePlayback,
  movieBoxHelp,
  playMovie,
} from "./frontend/movie";
import { NetLobby } from "./frontend/netLobby";
import { loadConfig, storeConfig } from "./frontend/progress";
import { HELP_PAGES, HelpPanel, INTRO_MS, LOAD_TIPS } from "./frontend/Scenes";
import { stageScale } from "./frontend/stage";
import { uiSounds } from "./frontend/uiSound";
import { isLocalhost, type MenuChoice } from "./routing";
import type { MenuDialog, MenuLoading, MenuState } from "./state";
import { W9MessageBox } from "./win9x/Win9x";

export { finishedMapEndsSession, recordSoloWin } from "./frontend/progress";

/**
 * frame_step_game's finished arm (0x00409762..0x00409794): the map's
 * post-mission movie over the whole width, on a cleared screen, waited out
 * before the session goes on. The front end is down: Space or a left click
 * skips it (0x0045a666, 0x0045a85e).
 */
export function playPostMissionMovie(mapId: string, audio: AudioEngine): Promise<MovieEnd> {
  const row = rowOfMap(mapId);
  if (row < 0) return Promise.resolve("unavailable");
  return playMovie(FE_PA_MAPS[row].postMovie, MOVIE_BOX_FULL, {
    level: audio.getLevels().movies,
    frontEnd: false,
    clearFirst: true,
  }).done;
}
export { createInGameMenu, type InGameMenu } from "./inGame";
// Re-exported so `import { buildModeQuery } from "./menu"` keeps working for
// main.ts and the routing tests. The implementations are pure and live apart
// from the DOM on purpose (docs/specs/ui.md §5).
export {
  apiBase,
  buildModeQuery,
  DIFFICULTY_PLATES,
  difficultyFromParams,
  extraFromParams,
  isLocalhost,
  loadoutFromParams,
  type MenuChoice,
  normalizeRoomCode,
  randomRoomCode,
} from "./routing";

export interface MenuOptions {
  audio: AudioEngine;
  /** A START (or a localhost debug link): main.ts starts the mode in-process. */
  onChoice(
    choice: MenuChoice,
    mapId: string,
    loadout: Loadout,
    difficulty: number,
    rules: GameRules,
  ): void;
  /**
   * HOST / JOIN pressed: open the chosen session under `lobby`, which then
   * reports its progress and the peer's messages (main.ts wires the lockstep).
   */
  openNet(choice: MenuChoice, lobby: NetLobby): void;
  /**
   * START was pressed on `mapId`: the loading screen is up, the arena loads
   * under it. Resolves once the arena is there (at once when it already is);
   * rejects when it could not be loaded — the match then does not start.
   */
  onSelect(mapId: string): Promise<void>;
  /** PREFERENCES changed the texture option (persisted already). */
  onTexPref(pref: TexPref): void;
  /** PREFERENCES changed the Bloom switch (persisted already). */
  onBloom(enabled: boolean): void;
  /** The controls screen saved; player 1's table applies at once. */
  onControls(table: Binding[]): void;
}

/** Handle returned by runMenu so a late `beforeinstallprompt` can add Install. */
export interface MenuHandle {
  /** Reveals the Install link and wires it to `prompt`. */
  offerInstall(prompt: () => void): void;
  /** Fades the menu out and removes it from the DOM. */
  dismiss(): void;
}

/**
 * How long the loading screen's bar takes to fill. The original's follows the
 * container read (res_stream_progress); Metropolis streams its arena, so the
 * bar is timed (fcop-fidelity.md F18).
 */
export const LOADING_MS = 2400;
/** The full bar holds this long before the match. */
export const LOADING_HOLD_MS = 150;

/** The bar's fill at `elapsed` ms: progress in 1024ths, times 200 / 1024 (launch.c). */
export function loadingFill(elapsedMs: number): number {
  const progress = Math.floor(Math.min(1, Math.max(0, elapsedMs / LOADING_MS)) * 1024);
  return Math.floor((progress * 200) / 1024);
}

/** A rectangle's edges, as getBoundingClientRect gives them. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * The arrow keys' step: of `others`, the one whose centre lies in direction
 * (dx, dy) from `from`'s and is nearest, a sideways offset counting double so
 * a column is walked before the next one is jumped to. -1 when none lies there.
 */
export function nearestInDirection(from: Box, others: readonly Box[], dx: number, dy: number) {
  const cx = (from.left + from.right) / 2;
  const cy = (from.top + from.bottom) / 2;
  let best = -1;
  let bestCost = Infinity;
  for (let i = 0; i < others.length; i++) {
    const o = others[i];
    const ox = (o.left + o.right) / 2 - cx;
    const oy = (o.top + o.bottom) / 2 - cy;
    const along = ox * dx + oy * dy;
    if (along <= 0.5) continue;
    const across = Math.abs(ox * dy) + Math.abs(oy * dx);
    const cost = along + across * 2;
    if (cost < bestCost) {
      bestCost = cost;
      best = i;
    }
  }
  return best;
}

/** The loading screen for the arena on `row`: its name and one of the tips. */
function loadingOf(row: number): MenuLoading {
  return {
    name: FE_PA_MAPS[row].name,
    tip: Math.floor(Math.random() * LOAD_TIPS.length),
    fill: 0,
    keys: loadControls()[0],
    ready: false,
  };
}

/** The intro plays once a browser session, not again after every match. */
const INTRO_SEEN_KEY = "metropolis.intro.seen";

function introWanted(): boolean {
  try {
    if (new URLSearchParams(location.search).get("intro") === "0") return false;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    if (sessionStorage.getItem(INTRO_SEEN_KEY)) return false;
    sessionStorage.setItem(INTRO_SEEN_KEY, "1");
    return true;
  } catch {
    return false; // no storage: no way to play it only once
  }
}

/** Builds and mounts the front end. A START emits onChoice. */
export function runMenu(opts: MenuOptions): MenuHandle {
  const root = document.createElement("div");
  root.className = "menu-root";
  document.body.appendChild(root);
  uiSounds.preload();

  const state: MenuState = {
    screen: createScreen(loadConfig()),
    scale: stageScale(innerWidth, innerHeight),
    view: [innerWidth, innerHeight],
    dialog: null,
    loading: null,
    intro: introWanted(),
    netChoice: null,
    lobby: null,
    netStart: null,
  };
  let installPrompt: (() => void) | undefined;
  let raf = 0;
  let last = performance.now();
  let loadingStart = -1;
  /** CONTINUE was pressed: the match is on its way. */
  let going = false;
  let gone = false;
  /** The movie on the screen (frontend/movie.ts): the front end is frozen under it. */
  let movie: MoviePlayback | null = null;

  /**
   * movie_play over the front end: nothing steps or takes a click while it
   * runs; afterwards the screen is drawn again (frontend_first_frame). A movie
   * this browser cannot show is today's refusal, sound 3.
   */
  const showMovie = (
    name: string,
    box: MovieBox,
    then?: (end: MovieEnd) => void,
    frontEnd = true,
    clearFirst = false,
  ): void => {
    if (gone || movie) return;
    const playing = playMovie(name, box, {
      level: opts.audio.getLevels().movies,
      frontEnd,
      clearFirst,
      stopUiSound: () => uiSounds.stop(),
    });
    movie = playing;
    void playing.done.then((end) => {
      if (movie === playing) movie = null;
      if (gone) return;
      if (end === "unavailable" && frontEnd && !then) uiSounds.play(SND_REFUSED);
      last = performance.now();
      draw();
      then?.(end);
    });
  };
  const fullScreen = (): boolean => !!document.fullscreenElement;

  const config = () => state.screen.config;

  /** The arena could not be loaded: the loading screen comes down, a box says so. */
  const loadFailed = (): void => {
    if (gone || !state.loading) return;
    state.loading = null;
    loadingStart = -1;
    going = false;
    open({
      kind: "box",
      text: t("arena.loadFailed"),
      caption: t("box.arena"),
      icon: "stop",
      buttons: ["OK"],
    });
    cancelAnimationFrame(raf);
    last = performance.now();
    raf = requestAnimationFrame(step);
  };

  /**
   * Every start goes through here: the arena first (opts.onSelect, which the
   * loading screen has asked for already and which settles at once then), the
   * mode after it. An arena that could not be loaded starts nothing: the
   * loading screen comes down and a box says so; START tries again.
   */
  const go = (choice: MenuChoice, mapId: string, loadout: Loadout, difficulty: number): void => {
    if (gone) return;
    const extraWeapons = config().extraWeapons;
    opts.onSelect(mapId).then(() => {
      if (gone) return;
      opts.onChoice(choice, mapId, loadout, difficulty, { extraWeapons });
    }, loadFailed);
  };

  const pickedMap = (): string => FE_PA_MAPS[config().pick0].mapId;

  const open = (dialog: MenuDialog | null): void => {
    state.dialog = dialog;
    draw();
  };

  /** HOST / JOIN pressed: a lobby on the local config's picks, and main.ts opens it. */
  const connect = (choice: MenuChoice, name: string): NetLobby => {
    const c = config();
    const lobby = new NetLobby({
      name,
      picks: [0, 1].map((p) => ({ loadout: [...c.loadout[p]], difficulty: c.difficulty[p] })),
      mapRow: c.pick0,
      extraWeapons: c.extraWeapons,
    });
    opts.openNet(choice, lobby);
    return lobby;
  };

  /** CANCEL, or the peer gone: frontend_begin(1), back to the offline set. */
  const leaveLobby = (): void => {
    state.lobby?.close();
    state.lobby = null;
    state.netChoice = null;
    enterSet(state.screen, "pa_1p", null);
  };

  /** The lobby's news onto the networked screen (and the two ways out of it). */
  const syncLobby = (): void => {
    const lobby = state.lobby;
    const net = state.screen.net;
    if (!lobby || !net) return;
    const own = lobby.slot;
    const peer = lobby.picks[lobby.peerSlot];
    net.hosting = lobby.hosting;
    net.peer = lobby.peerName;
    net.extraWeapons = lobby.extraWeapons;
    net.peerPicks = { loadout: [...peer.loadout], difficulty: peer.difficulty };
    state.screen.ready = [lobby.ready[0], lobby.ready[1]];
    config().loadout[own] = [...lobby.picks[own].loadout];
    // input.c 0x09: setup choice 0 writes the joiner's pick 0.
    if (!lobby.hosting && lobby.mapRow >= 0 && lobby.mapRow < FE_PA_MAPS.length) {
      config().pick0 = lobby.mapRow;
    }
    if (lobby.phase === "gone" && state.dialog?.kind !== "box") {
      // 0x18: "The other player has dissconnected." (retail's typo), then
      // frontend_begin(1).
      open({
        kind: "box",
        text: t("box.peerGone"),
        caption: t("box.network"),
        icon: "stop",
        buttons: ["OK"],
        after: leaveLobby,
      });
      return;
    }
    if (lobby.phase === "started" && lobby.config && !state.netStart) {
      // Both ready: the original's next state 4, the loading screen.
      const cfg = lobby.config;
      state.netStart = cfg;
      const row = rowOfMap(cfg.mapId);
      state.loading = loadingOf(row >= 0 ? row : config().pick0);
      loadingStart = performance.now();
      going = false;
      opts.onSelect(cfg.mapId).catch(loadFailed);
    }
    draw();
  };

  const start = (): void => {
    if (state.screen.net && state.lobby) {
      // The lobby's START (0x00409f60): this side's ready bit, to the peer;
      // both set is the start (the host's begin, netLobby.ts).
      state.lobby.setReady(true);
      return;
    }
    const row = config().pick0;
    state.loading = loadingOf(row);
    loadingStart = performance.now();
    going = false;
    // Solo waits for CONTINUE under a full bar: a failure is said at once.
    opts.onSelect(FE_PA_MAPS[row].mapId).catch(loadFailed);
    draw();
  };

  /**
   * The loading screen's CONTINUE (solo) or READY (networked). Networked, each
   * peer presses its own: the lockstep steps no tick until both are in the
   * match, so the first one in waits there for the other ("Waiting for
   * opponent", main.ts) and nothing new crosses the wire.
   */
  const proceed = (): void => {
    if (!state.loading?.ready || going) return;
    going = true;
    const agreed = state.netStart;
    if (agreed) {
      if (!state.netChoice || !state.lobby) return;
      const own = state.lobby.slot;
      go(state.netChoice, agreed.mapId, agreed.loadouts[own], agreed.difficulties[own]);
      return;
    }
    const c = config();
    const row = c.pick0;
    go(
      { mode: "warden", difficulty: c.subpick[row] + 1 },
      FE_PA_MAPS[row].mapId,
      loadoutOfEntries(c.loadout[0]),
      c.difficulty[0],
    );
  };

  const act = (a: FeAction): void => {
    switch (a) {
      case "load_game":
        open({ kind: "load" });
        return;
      case "save_game":
        open({ kind: "save" });
        return;
      case "host":
        open({ kind: "host" });
        return;
      case "join":
        open({ kind: "join" });
        return;
      case "options":
        open({ kind: "options" });
        return;
      case "start":
        start();
        return;
      // HELP: the original plays multibrf.mpg (0x00409c4e); Metropolis shows
      // its own animated briefing in the player's language (ui.md "Animations").
      case "help":
        open({ kind: "help", step: 0 });
        return;
      // BRIEFING: the row's briefing (0x00409dfa) -- disabled in PA by the gate.
      case "briefing":
        showMovie(FE_PA_MAPS[config().pick0].briefing, movieBoxHelp(fullScreen()));
        return;
      // The film strip: the row's post-mission movie, full width (0x0040ac08).
      case "replay":
        showMovie(FE_PA_MAPS[config().pick0].postMovie, MOVIE_BOX_FULL, undefined, true, true);
        return;
      case "cancel":
        leaveLobby();
        return;
      case "unready":
        state.lobby?.setReady(false);
        return;
      case "net_loadout":
        if (state.lobby) state.lobby.setLoadout(config().loadout[state.lobby.slot]);
        return;
      case "net_difficulty":
        if (state.lobby) state.lobby.setDifficulty(config().difficulty[state.lobby.slot]);
        return;
      case "net_map":
        state.lobby?.setMapRow(config().pick0);
        return;
      // NEW GAME, QUIT and the mode and player buttons are not on the page
      // (Screen.tsx); the model's actions for them have no effect here.
      default:
        return;
    }
  };

  const handle = (r: FeResult): void => {
    uiSounds.playAll(r.sounds);
    for (const a of r.actions) act(a);
    if (r.redraw || r.actions.length > 0) {
      if (!state.screen.net) storeConfig(state.screen.config);
      draw();
    }
  };

  // Both ready is the start: the screen takes no more clicks while the host's
  // START is on its way (the original's next state 4).
  const blocked = (): boolean =>
    state.intro === true ||
    movie !== null ||
    state.dialog !== null ||
    state.loading !== null ||
    gone ||
    (state.screen.net !== null && !!state.lobby?.bothReady);
  const MASKS = [1, 2, 4];

  // The buttons are HTML and take their own clicks (onActivate). What is left
  // of the original's pointer walk (0x0040bbe0) is the press that lands on no
  // panel: UI sound 3, and a ready side taking its ready back. A finger on the
  // page scrolls it and is no such press.
  const onDown = (e: PointerEvent): void => {
    if (blocked() || e.pointerType === "touch") return;
    if ((e.target as Element | null)?.closest?.("button, .fe-platform")) return;
    e.preventDefault();
    handle(pointerButton(state.screen, -1, -1, MASKS[e.button] ?? 1, true));
  };
  const onUp = (e: PointerEvent): void => {
    if (gone) return;
    if (blocked()) {
      // A release while a dialog is up still lets go of the button.
      state.screen.buttons &= ~(MASKS[e.button] ?? 1);
      return;
    }
    handle(pointerButton(state.screen, -1, -1, MASKS[e.button] ?? 1, false));
  };
  // The intro (frontend/Scenes.tsx) lifts itself off after INTRO_MS; any key
  // or press ends it at once and does nothing else.
  let introTimer = 0;
  const endIntro = (): void => {
    if (!state.intro) return;
    state.intro = false;
    clearTimeout(introTimer);
    removeEventListener("keydown", skipIntro, true);
    removeEventListener("pointerdown", skipIntro, true);
    draw();
  };
  const skipIntro = (e: Event): void => {
    e.preventDefault();
    e.stopPropagation();
    endIntro();
  };
  if (state.intro) {
    introTimer = window.setTimeout(endIntro, INTRO_MS);
    addEventListener("keydown", skipIntro, true);
    addEventListener("pointerdown", skipIntro, true);
  }
  const onContext = (e: Event): void => e.preventDefault();
  const onResize = (): void => {
    state.scale = stageScale(innerWidth, innerHeight);
    state.view = [innerWidth, innerHeight];
    draw();
  };
  // The keyboard (Metropolis' own; the original's front end takes the mouse
  // alone): the arrows walk the buttons by where they sit on the screen, Tab
  // walks them in order, Enter and Space fire the focused one (the browser's
  // own click on a <button>). With nothing focused the first arrow lands on
  // START.
  const onKey = (e: KeyboardEvent): void => {
    // The briefing's pages turn on the arrows; Escape closes it.
    const d = state.dialog;
    if (d?.kind === "help" && !state.intro) {
      const to = e.key === "ArrowRight" ? d.step + 1 : e.key === "ArrowLeft" ? d.step - 1 : d.step;
      if (e.key === "Escape") open(null);
      else if (to !== d.step && to >= 0 && to < HELP_PAGES.length) {
        open({ kind: "help", step: to });
      }
      return;
    }
    if (blocked()) return;
    const dx = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const dy = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (dx === 0 && dy === 0) return;
    const all = [
      ...root.querySelectorAll<HTMLButtonElement>(
        "button.fe-btn:not(:disabled), .fp button:not(:disabled)",
      ),
    ];
    if (all.length === 0) return;
    e.preventDefault();
    const from = all.includes(document.activeElement as HTMLButtonElement)
      ? (document.activeElement as HTMLButtonElement)
      : null;
    if (!from) {
      (root.querySelector<HTMLButtonElement>('[data-hit$=":11"]') ?? all[0]).focus();
      return;
    }
    const next = nearestInDirection(
      from.getBoundingClientRect(),
      all.filter((b) => b !== from).map((b) => b.getBoundingClientRect()),
      dx,
      dy,
    );
    if (next >= 0) all.filter((b) => b !== from)[next].focus();
  };
  addEventListener("keydown", onKey);
  root.addEventListener("pointerdown", onDown);
  addEventListener("pointerup", onUp);
  root.addEventListener("contextmenu", onContext);
  addEventListener("resize", onResize);

  // The frontend's step: the animated menus' one countdown, and the loading bar.
  const step = (now: number): void => {
    if (gone) return;
    const dt = Math.min(250, now - last);
    last = now;
    let redraw = false;
    if (state.loading) {
      const elapsed = now - loadingStart;
      const fill = loadingFill(elapsed);
      if (fill !== state.loading.fill) {
        state.loading = { ...state.loading, fill };
        redraw = true;
      }
      if (elapsed >= LOADING_MS + LOADING_HOLD_MS) {
        if (state.loading.fill !== 200) state.loading = { ...state.loading, fill: 200 };
        // The full bar waits for CONTINUE (solo) or READY (networked), so the
        // key legend can be read (owner's decision 2026-12-10). A pad's button
        // presses it too.
        if (!state.loading.ready) {
          state.loading = { ...state.loading, ready: true };
          redraw = true;
        } else if (!going) {
          const pad = firstPad();
          const control = pad ? firstJoyControl(pad) : -1;
          if (control >= 0 && control <= JOY_BUTTON_MAX) proceed();
        }
      }
    } else if (!state.dialog && !movie && tickMenus(state.screen, dt)) {
      redraw = true;
    }
    if (redraw) draw();
    raf = requestAnimationFrame(step);
  };

  function overlay(): ComponentChildren {
    const d = state.dialog;
    if (!d) return null;
    const close = (): void => open(null);
    switch (d.kind) {
      case "options":
        return h(OptionsDialog, {
          audio: opts.audio,
          onClose: close,
          onTexPref: opts.onTexPref,
          onBloom: opts.onBloom,
          onControls: (tables: Binding[][]) => opts.onControls(tables[0]),
          // In the networked lobby the rules are the host's, the joiner's greyed.
          rules: { extraWeapons: state.lobby ? state.lobby.extraWeapons : config().extraWeapons },
          rulesLocked: !!state.lobby && !state.lobby.hosting,
          onRules: (r: GameRules) => {
            if (state.lobby) {
              state.lobby.setExtraWeapons(r.extraWeapons);
              return;
            }
            const c = config();
            c.extraWeapons = r.extraWeapons;
            // A weapon whose switch went off goes back to entry 0.
            for (let p = 0; p < 2; p++) c.loadout[p] = allowedEntries(c.loadout[p], r.extraWeapons);
            storeConfig(c);
            draw();
          },
        });
      case "save":
      case "load":
        return h(SaveLoadDialog, {
          mode: d.kind,
          config: state.screen.config,
          onDone: (res) => {
            if (res?.loaded) {
              state.screen.config = res.loaded;
              storeConfig(res.loaded);
            }
            open(res?.box ? { kind: "box", ...res.box } : null);
          },
        });
      case "host":
      case "join":
        return h(d.kind === "host" ? HostDialog : JoinDialog, {
          onConnect: connect,
          onDone: (r) => {
            if (r) {
              // EndDialog(1) once linked: the networked set, the peer named.
              state.netChoice = r.choice;
              state.lobby = r.lobby;
              state.netStart = null;
              enterSet(state.screen, "net_pa", {
                hosting: r.lobby.hosting,
                peer: r.lobby.peerName,
                extraWeapons: r.lobby.extraWeapons,
              });
              r.lobby.onChange = syncLobby;
              state.dialog = null;
              syncLobby();
              return;
            }
            open(null);
          },
        });
      case "help":
        return h(HelpPanel, {
          step: d.step,
          onStep: (step: number) => {
            uiSounds.playAll([SND_CLICK]);
            open({ kind: "help", step });
          },
          onClose: close,
        });
      case "box":
        return h(W9MessageBox, {
          text: d.text,
          caption: d.caption,
          icon: d.icon,
          buttons: d.buttons,
          onAnswer: (answer: string) => {
            open(null);
            d.after?.(answer);
            draw();
          },
        });
    }
  }

  function draw(): void {
    if (gone) return;
    render(
      App({
        state,
        installPrompt,
        showDebugModes: isLocalhost(),
        onDebug: (mode) => {
          const c = config();
          go({ mode }, pickedMap(), loadoutOfEntries(c.loadout[0]), c.difficulty[0]);
        },
        overlay: overlay(),
        onActivate: (role, index) => {
          if (blocked()) return;
          handle(activate(state.screen, role, index));
        },
        onContinue: proceed,
        onLocale: (locale) => {
          if (blocked() || locale === getLocale()) return;
          saveLocalePref(locale);
          setLocale(locale);
          uiSounds.playAll([SND_CLICK]);
          draw();
        },
      }),
      root,
    );
  }

  draw();
  raf = requestAnimationFrame(step);
  // No movie at boot: the original plays ea_logo and intro before the front
  // end (game_main 0x0045af0d, 0x0045af46); Metropolis opens on the front end
  // (owner's decisions 2026-12-06 and 2026-12-09, ui.md "Movies").

  return {
    offerInstall(prompt: () => void): void {
      installPrompt = prompt;
      draw();
    },
    dismiss(): void {
      if (gone) return;
      endIntro();
      gone = true;
      movie?.stop();
      cancelAnimationFrame(raf);
      root.removeEventListener("pointerdown", onDown);
      removeEventListener("pointerup", onUp);
      root.removeEventListener("contextmenu", onContext);
      removeEventListener("resize", onResize);
      removeEventListener("keydown", onKey);
      root.classList.add("is-leaving");
      let removed = false;
      const remove = (): void => {
        if (removed) return;
        removed = true;
        // Unmount before dropping the node so effects (the lobby fetch) tear
        // down instead of resolving into a detached tree.
        render(null, root);
        root.remove();
      };
      // transitionend can be swallowed (display changes, reduced motion) — the
      // timeout guarantees the DOM never keeps a dead overlay around.
      root.addEventListener("transitionend", remove, { once: true });
      setTimeout(remove, 500);
    },
  };
}
