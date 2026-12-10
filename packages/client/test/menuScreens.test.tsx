// The front end rendered to a string. No jsdom: App and the screen are pure
// functions of the state precisely so this is possible.
//
// Scope note. `preact-render-to-string` cannot render the hook-using dialogs
// here, because bun's workspace resolution gives it its own preact instance
// (three copies land in node_modules/.bun, and hook state lives on the client
// copy's vnodes). That is why App and the screen are hook-free -- and why the
// dialogs' pure parts are tested in menuDialogs.test.ts and the dialogs
// themselves in a browser.

import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { render } from "preact-render-to-string";
import { setLocale } from "../src/i18n/locale";
import { presetTable } from "../src/input/bindings";
import { App, type AppProps } from "../src/menu/App";
import { OnlineDialog } from "../src/menu/dialogs/NetDialogs";
import { FE_GROUPS } from "../src/menu/frontend/frontendData.generated";
import { createScreen, enterSet, newGameConfig } from "../src/menu/frontend/model";
import { HELP_PAGES, HelpPanel } from "../src/menu/frontend/Scenes";
import type { MenuState } from "../src/menu/state";

/** Player 1 on the default preset, as the loading screen is handed it. */
const KEYS = presetTable(0, 3);

function baseState(patch: Partial<MenuState> = {}): MenuState {
  return {
    screen: createScreen(newGameConfig()),
    scale: 2,
    dialog: null,
    loading: null,
    netChoice: null,
    ...patch,
  };
}

function renderApp(state: MenuState, extra: Partial<AppProps> = {}): string {
  return render(<App state={state} {...extra} />);
}

/** The pictures drawn, in draw order. */
function pictures(html: string): string[] {
  return [...html.matchAll(/src="\/ui\/frontend\/([^"]+)"/g)].map((m) => m[1]);
}

describe("the main screen", () => {
  test("the whole screen is HTML: no group's backdrop is drawn", () => {
    const html = renderApp(baseState());
    const pics = pictures(html);
    // The dossier, the loadout column, the Sky Captain's level and the map of
    // Los Angeles are laid out as HTML (Screen.tsx, Panels.tsx).
    for (const f of ["bmp064.png", "bmp065.png", "bmp067.png", "bmp071.png", "bmp066.png"]) {
      expect(pics).not.toContain(f);
    }
    expect(html).toContain('data-fe="column_left"');
    expect(html).toContain('data-fe="sky_captain"');
    expect(html).toContain('data-fe="radio_pa"');
    expect(html).not.toContain('data-fe="column_right"'); // no second column in 1P
  });

  test("the left column of five buttons and START; BRIEFING is not drawn", () => {
    const html = renderApp(baseState());
    for (const name of ["LOAD GAME", "SAVE GAME", "ONLINE", "PREFERENCES", "HELP", "START"]) {
      expect(html).toContain(`>${name}<`);
    }
    // One ONLINE button stands for the original's two (owner's decision 2026-12-10).
    expect(html).not.toContain(">HOST GAME<");
    expect(html).not.toContain(">JOIN GAME<");
    expect(html).not.toContain(">BRIEFING<"); // disabled in PA
    // No button bitmap is left on the screen (owner's decision 2026-12-06).
    expect(pictures(html)).not.toContain("bmp081.png");
  });

  test("the arena list: the pick pressed, Bug Hunt locked, nothing completed on a new game", () => {
    const html = renderApp(baseState());
    for (const name of ["Proving Ground", "Urban Jungle", "Hollywood Keys", "Venice Beach"]) {
      expect(html).toContain(`>${name}<`);
    }
    expect(html).toContain(">La Cantina<");
    // Urban Jungle (row 1) is the pick; exactly one row is pressed.
    expect(html).toMatch(/class="fp-map is-picked"[^>]*data-fe="radio_pa:1"/);
    expect(html.match(/class="fp-map[^"]*"[^>]*aria-pressed="true"/g)).toHaveLength(1);
    expect(html).not.toContain(">Bug Hunt<");
    expect(html).toContain(">Locked<");
    expect(html).not.toContain(">Completed<");
    expect(html).not.toContain("fp-replay");
  });

  test("the loadout column, NORMAL, the red walker, level 1 and its taunt", () => {
    const html = renderApp(baseState());
    const pics = pictures(html);
    expect(pics).toContain("bmp073.png"); // Powered Mini-Gun icon
    expect(pics).toContain("bmp148.png"); // the red walker
    for (const name of ["Powered Mini-Gun", "Hell Fire 2000", "Mortar Launcher"]) {
      expect(html).toContain(`>${name}<`);
    }
    expect(html).toContain('data-fe="column_left:difficulty">Normal<');
    expect(html).toContain('data-fe="sky_captain:level">1<');
    expect(html).toContain("Come out, come out wherever you are...");
    expect(html).not.toContain("Waiting"); // WAITING is locked offline
    // Level 1 on a new game: neither chevron has anywhere to go.
    expect(html).toMatch(/aria-label="Lower level"[^>]*disabled/);
    expect(html).toMatch(/aria-label="Higher level"[^>]*disabled/);
  });

  test("a finished map reads Completed and offers its movie", () => {
    const c = newGameConfig();
    c.paLevel[1] = 10;
    const html = renderApp(baseState({ screen: createScreen(c) }));
    expect(html).toContain(">Completed<");
    expect(html).toContain("fp-replay");
    expect(html).toContain("Arena completed: every level is open.");
  });

  test("the networked set: CANCEL, both columns, the Connected To caption", () => {
    const s = createScreen(newGameConfig());
    enterSet(s, "net_pa", { hosting: true, peer: "Room ABCDE", extraWeapons: 0 });
    const html = renderApp(baseState({ screen: s }));
    const pics = pictures(html);
    expect(html).toContain(">CANCEL<");
    expect(html).toContain('data-fe="column_right"'); // the right player column
    expect(pics).toContain("bmp147.png"); // the blue walker
    expect(html).not.toContain(">NEW GAME<");
    expect(html).not.toContain('data-fe="sky_captain"'); // no Sky Captain online
    expect(html).toContain("Connected To:");
    expect(html).toContain("  Room ABCDE");
  });

  test("the networked lobby: the peer's picks in its column, Waiting over a ready player", () => {
    const s = createScreen(newGameConfig());
    enterSet(s, "net_pa", {
      hosting: true,
      peer: "Jurgen",
      extraWeapons: 0,
      peerPicks: { loadout: [3, 0, 0], difficulty: 0 },
    });
    const idle = renderApp(baseState({ screen: s }));
    expect(idle).toContain("  Jurgen");
    expect(idle).not.toContain("Waiting");
    // The peer's gun entry 3 at its column's first slot, its difficulty HARD.
    const peerGun = FE_GROUPS.column_right.menus[0].entries[3].file;
    expect(idle).toContain(`src="/ui/frontend/${peerGun}"`);
    expect(idle).toContain('data-fe="column_right:difficulty">Hard<');
    s.ready[1] = true;
    expect(renderApp(baseState({ screen: s }))).toContain("Waiting");
    // The peer's column is read-only: its panel is locked, this side's is not.
    expect(idle).toMatch(/class="w9 fp fp-loadout is-locked"[^>]*data-fe="column_right"/);
    expect(idle).toMatch(/class="w9 fp fp-loadout"[^>]*data-fe="column_left"/);
  });

  test("a joiner reads that the host picks the arena", () => {
    const s = createScreen(newGameConfig());
    enterSet(s, "net_pa", { hosting: false, peer: "x", extraWeapons: 0 });
    expect(renderApp(baseState({ screen: s }))).toContain("The host picks");
  });

  test("every button of the main group is a real button with its caption as text", () => {
    const html = renderApp(baseState());
    for (const name of ["LOAD GAME", "ONLINE", "PREFERENCES", "HELP", "START"]) {
      expect(html).toMatch(new RegExp(`<button[^>]*class="fe-btn"[^>]*>${name}</button>`));
    }
    expect(html).not.toContain(">BRIEFING<"); // disabled in PA: not drawn
  });

  test("the page covers the viewport, whatever its shape", () => {
    const wide = renderApp(baseState({ scale: 2.25, view: [1920, 1080] }));
    expect(wide).toMatch(
      /class="fe-page"[^>]*style="width:853\.3\d+px;height:480px;transform:scale\(2\.25\)"/,
    );
    expect(wide).toContain('class="fe-root"');
    const tall = renderApp(baseState({ scale: 0.609375, view: [390, 844] }));
    expect(tall).toContain('class="fe-root is-tall"');
    expect(tall).toMatch(/class="fe-page"[^>]*style="width:320px;/);
    // A phone held sideways: the page at the screen's width, in a scroller.
    const short = renderApp(baseState({ scale: 0.8125, view: [844, 390] }));
    expect(short).toMatch(
      /<div data-scroll[^>]*overflow:hidden auto[^>]*><div class="fe-page"[^>]*style="width:640px;height:480px;transform:scale\(1\.31875\)"/,
    );
    expect(wide).not.toContain("data-scroll");
    expect(tall).not.toContain("data-scroll");
    // Without a viewport the page is the original's screen at the stage's scale.
    expect(renderApp(baseState({ scale: 3 }))).toContain(
      "width:640px;height:480px;transform:scale(3)",
    );
  });

  test("no button is placed by the original's pixel; the nav keeps its three blocks", () => {
    const html = renderApp(baseState());
    expect(html).not.toMatch(/class="fe-btn"[^>]*style=/);
    expect(html.match(/class="fe-nav-block"/g)).toHaveLength(3);
    // START sits with the arena list.
    expect(html).toMatch(/class="fe-actions"><button[^>]*data-fe="main_offline:11"/);
  });

  test("what does nothing in a browser is not on the page, offline or in the lobby", () => {
    const s = createScreen(newGameConfig());
    enterSet(s, "net_pa", { hosting: true, peer: "x", extraWeapons: 0 });
    for (const html of [renderApp(baseState()), renderApp(baseState({ screen: s }))]) {
      for (const name of ["NEW GAME", "QUIT", "PRECINCT ASSAULT", "1 PLAYER", "2 PLAYER"]) {
        expect(html, name).not.toContain(`>${name}<`);
      }
      // The PA / CW and 1P / 2P buttons are short of a caption: by their panels.
      for (const g of [FE_GROUPS.main_offline, FE_GROUPS.main_network]) {
        g.panels.forEach((p, i) => {
          if (!/_(game_mode|players|quit|new_game)$/.test(p.callback)) return;
          expect(html).not.toContain(`data-fe="${g.key}:${i}"`);
        });
      }
    }
  });

  test("under a dialog the page is dimmed and takes no press", () => {
    expect(renderApp(baseState())).not.toContain("is-under");
    expect(renderApp(baseState({ dialog: { kind: "options" } }))).toContain(
      'class="fe-page is-under"',
    );
  });

  test("the loading screen: the arena's name, the bar's fill and a tip, no bitmap", () => {
    const html = renderApp(
      baseState({ loading: { name: "Urban Jungle", tip: 3, fill: 120, keys: KEYS, ready: false } }),
    );
    expect(html).toContain('data-fe="loading"');
    expect(html).toContain(">Urban Jungle<");
    expect(html).toMatch(/data-fe="loading:fill" style="width:60%"/);
    expect(html).toContain('aria-valuenow="60"');
    expect(html).toContain("A tank costs 1 point at your base.");
    expect(pictures(html)).toEqual([]);
    expect(html).not.toContain('data-fe="screen"'); // the front end is gone under it
  });

  test("every tip index lands on a tip", () => {
    for (const tip of [0, 5, 6, -1, 17]) {
      const html = renderApp(
        baseState({ loading: { name: "x", tip, fill: 0, keys: KEYS, ready: false } }),
      );
      expect(html).toMatch(/class="sc-load-tip-head">Tip:<\/span> \S/);
    }
  });
});

describe("the animated screens", () => {
  test("the intro lies over the front end only while it runs", () => {
    expect(renderApp(baseState())).not.toContain('data-fe="intro"');
    const html = renderApp(baseState({ intro: true }));
    expect(html).toContain('data-fe="intro"');
    expect(html).toContain("sc-badge");
    expect(html).toContain("Any key to skip");
    expect(html).toContain('data-fe="screen"'); // the front end is up under it
    // Ten letters, each on its own beat.
    expect(html.match(/animation-delay:\d+ms">[A-Z]</g)).toHaveLength(10);
  });

  test("HELP is six pages, each with a diagram, a title and a text", () => {
    expect(HELP_PAGES).toHaveLength(6);
    const seen = new Set<string>();
    for (let step = 0; step < HELP_PAGES.length; step++) {
      const html = render(<HelpPanel step={step} onStep={() => {}} onClose={() => {}} />);
      expect(html).toContain(`sc-board--${HELP_PAGES[step].scene}`);
      expect(html).toContain(`>${step + 1} / 6<`);
      const title = /class="sc-help-title">([^<]+)</.exec(html)?.[1] ?? "";
      const text = /class="sc-help-text">([^<]+)</.exec(html)?.[1] ?? "";
      expect(title.length).toBeGreaterThan(5);
      expect(text.length).toBeGreaterThan(80);
      seen.add(title);
      // Back is off on the first page; the last one closes instead of going on.
      expect(/disabled[^>]*>Back</.test(html)).toBe(step === 0);
      expect(html.includes(">Close<")).toBe(step === HELP_PAGES.length - 1);
      expect(html.includes(">Next<")).toBe(step < HELP_PAGES.length - 1);
    }
    expect(seen.size).toBe(6);
  });

  test("a page outside the briefing is its nearest end", () => {
    const html = render(<HelpPanel step={99} onStep={() => {}} onClose={() => {}} />);
    expect(html).toContain(">6 / 6<");
  });

  test("the loading screen shows player 1's keys and waits for CONTINUE", () => {
    const loading = { name: "Urban Jungle", tip: 0, fill: 200, keys: KEYS, ready: false };
    const filling = renderApp(baseState({ loading }), { onContinue: () => {} });
    // Every key of the WASD preset with what it does; the weapons marked.
    expect(filling).toMatch(/class="kl-key"[^>]*><b>W<\/b><i>Forward<\/i>/);
    expect(filling).toMatch(/class="kl-key is-fire"[^>]*><b>J<\/b><i>Gun<\/i>/);
    expect(filling).toMatch(/class="kl-key"[^>]*><b>T<\/b><i>Transform<\/i>/);
    expect(filling).toMatch(/class="kl-key is-off"[^>]*><b>G<\/b><\/span>/);
    // CONTINUE is there but dead until the bar is full.
    expect(filling).toMatch(/<button[^>]*data-fe="loading:go"[^>]*disabled[^>]*>Continue/);
    const ready = renderApp(baseState({ loading: { ...loading, ready: true } }), {
      onContinue: () => {},
    });
    expect(ready).toMatch(/<button[^>]*data-fe="loading:go"[^>]*>Continue/);
    expect(ready).not.toMatch(/<button[^>]*data-fe="loading:go"[^>]*disabled/);
    // A networked start waits too: each peer presses READY.
    const net = renderApp(
      baseState({ loading: { ...loading, ready: true }, netStart: {} as MenuState["netStart"] }),
      { onContinue: () => {} },
    );
    expect(net).toMatch(/<button[^>]*data-fe="loading:go"[^>]*>Ready/);
    expect(net).toContain("loading:keys");
    expect(net).not.toContain("loading:peer");
    const named = renderApp(
      baseState({
        loading: { ...loading, peer: "<Ada>", ready: true },
        netStart: {} as MenuState["netStart"],
      }),
    );
    expect(named).toMatch(/data-fe="loading:peer">Against &lt;Ada> — </);
    const pad = renderApp(baseState({ loading: { ...loading, keys: presetTable(0, 1) } }));
    // A gamepad table is a picture of a pad, each bound control named.
    expect(pad).toMatch(/<svg class="kl-pad"/);
    expect(pad).toMatch(/<text[^>]*>↑ Forward<\/text>/);
    expect(pad).toMatch(/<text[^>]*fill="#ffd166"[^>]*>Gun<\/text>/);
    expect(pad.match(/<text/g)?.length).toBe(14);
    expect(pad).not.toContain("<b>Esc</b>");
  });

  test("the briefing and the loading screen speak German", () => {
    setLocale("de");
    try {
      const help = render(<HelpPanel step={0} onStep={() => {}} onClose={() => {}} />);
      expect(help).toContain("So wird gespielt");
      expect(help).toContain("Bring einen Panzer in die gegnerische Basis");
      expect(help).toContain(">Weiter<");
      const load = renderApp(
        baseState({ loading: { name: "La Cantina", tip: 0, fill: 0, keys: KEYS, ready: false } }),
      );
      expect(load).toContain("Einsatz in");
      expect(load).toContain("Tipp:");
    } finally {
      setLocale("en");
    }
  });

  test("the briefing is laid out on the page, the dialogs on the stage", () => {
    const html = renderApp(baseState({ dialog: { kind: "help", step: 0 } }), {
      overlay: <i data-over />,
    });
    expect(html).toMatch(/class="fe-page fe-page--over"[^>]*><i data-over/);
    expect(html).not.toContain("data-stage");
    const box = renderApp(baseState({ dialog: { kind: "options" } }), { overlay: <i data-over /> });
    expect(box).toMatch(/data-stage[^>]*><i data-over/);
  });
});

describe("the platform's links", () => {
  test("debug modes only when asked for, Install only once offered", () => {
    expect(renderApp(baseState())).not.toContain(">Fly<");
    expect(renderApp(baseState(), { showDebugModes: true })).toContain(">Fly<");
    expect(renderApp(baseState(), { showDebugModes: true })).toContain(">Sandbox<");
    expect(renderApp(baseState())).not.toContain(">Install<");
    expect(renderApp(baseState(), { installPrompt: () => {} })).toContain(">Install<");
  });

  test("none of the invented menu is left: no title, pills or How to play", () => {
    const html = renderApp(baseState(), { showDebugModes: true });
    expect(html).not.toContain("METROPOLIS");
    expect(html).not.toContain("How to play");
    expect(html).not.toContain("menu-pill");
  });
});

describe("escaping", () => {
  // Lobby names are other players' text (docs/specs/ui.md §1). JSX escapes
  // children, and preactToolchain.test.tsx pins that mechanism. What this adds
  // is the guarantee that no screen opts out of it.
  test("no menu or HUD source uses dangerouslySetInnerHTML", () => {
    const roots = ["src/menu", "src/ui", "src/render/hud"];
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (
          /\.tsx?$/.test(name) &&
          /dangerouslySetInnerHTML\s*=/.test(readFileSync(full, "utf8"))
        ) {
          offenders.push(full);
        }
      }
    };
    for (const r of roots) walk(join(import.meta.dir, "..", r));
    expect(offenders).toEqual([]);
  });

  test("a session name is escaped on the Connected To line", () => {
    const s = createScreen(newGameConfig());
    enterSet(s, "net_pa", {
      hosting: false,
      peer: '"><script>alert(1)</script>',
      extraWeapons: 0,
    });
    expect(renderApp(baseState({ screen: s }))).not.toContain("<script>");
  });
});

describe("ONLINE (owner's decision 2026-12-10)", () => {
  const dialog = (): string =>
    render(
      <OnlineDialog
        onConnect={() => {
          throw new Error("not opened");
        }}
        onDone={() => {}}
      />,
    );

  test("one dialog: a name, a game of one's own, a code to join with", () => {
    const html = dialog();
    expect(html).toContain("Play Online");
    for (const text of ["Player Name", "Your Code", "Join With a Code", "Connection Status"]) {
      expect(html, text).toContain(`<legend>${text}</legend>`);
    }
    expect(html).toMatch(/<button[^>]*id="online-create"[^>]*><span[^>]*>Create Game</);
    expect(html).toMatch(/<button[^>]*id="online-join"[^>]*><span[^>]*>Join</);
    // What the two dialogs it replaces asked for is gone.
    for (const gone of ["Connection Type", "Password", "Public", "Game Name"]) {
      expect(html, gone).not.toContain(gone);
    }
  });

  test("without a name neither button works, and the status line says why", () => {
    const html = dialog();
    expect(html).toMatch(/<button[^>]*id="online-create"[^>]*disabled/);
    expect(html).toMatch(/<button[^>]*id="online-join"[^>]*disabled/);
    expect(html).toContain("Enter your name first");
  });
});
