// The front end as a page of HTML that fills the viewport (ui.md "The screen",
// owner's decision 2026-12-09): the original's 640 x 480 screen is 4:3 and
// left black bars on every other shape, so Metropolis lays the same groups out
// again -- the main group's buttons, the arena list and START in a dossier
// on top, the two bottom groups under it -- in a grid that
// takes whatever room the window has, and in one column that fits it on a
// portrait screen. Nothing is placed by the original's pixel any more and its
// backdrops are not drawn.
//
// Two tabs choose what the page is for (menu-mode-tabs.md, owner's decision
// 2026-12-11): Single Player, the solo screen; Multiplayer, the same arena
// list and loadout with the online panel where the Sky Captain stands, and
// without START, LOAD GAME and SAVE GAME.
//
// Only what does something in a browser is on the page (owner's decision
// 2026-12-09, fcop-fidelity.md F8, F11, F21): NEW GAME, QUIT, the PRECINCT
// ASSAULT / CRIME WAR and 1 PLAYER / 2 PLAYER buttons and their two read-outs
// are not drawn. The model still knows them.
//
// What is drawn is still the model's: which group a set shows, which panels
// are disabled or hidden, what a menu reads, and every button fires the panel
// it stands for (model.ts `activate`). Hook-free: a pure function of the
// screen.

import type { JSX } from "preact";
import { LOCALES, type Locale } from "../../i18n/i18n";
import { getLocale, original, t } from "../../i18n/locale";
import { FE_CONNECTED_TO } from "./frontendData.generated";
import {
  type FeScreen,
  FLAG_DISABLED,
  FLAG_HIDDEN,
  type GroupRole,
  groupOf,
  panelFlags,
} from "./model";
import type { MenuTab, OnlineState } from "./online";
import {
  type Activate,
  LevelPanel,
  LoadoutPanel,
  MapPanel,
  type OnlineHandlers,
  OnlinePanelView,
} from "./Panels";
import type { FeGroup } from "./types";

/**
 * The networked top's extra (0x00409e70): "Connected To:" in light blue and
 * the peer two spaces in, grey, one line lower, in a fixed-pitch face.
 */
function ConnectedTo(props: { peer: string }) {
  const c = FE_CONNECTED_TO;
  const rgb = (v: readonly number[]): string => `rgb(${v[0]},${v[1]},${v[2]})`;
  return (
    <div class="fe-connected">
      <span class="fe-gdi" style={`color:${rgb(c.caption.rgb)}`}>
        {original(c.caption.text)}
      </span>
      <span class="fe-gdi" data-fe="peer" style={`color:${rgb(c.peer.rgb)}`}>
        {`  ${props.peer}`}
      </span>
    </div>
  );
}

/** A panel's caption: its picture's label up to the first bracket. */
function panelName(label: string | undefined): string {
  return (label ?? "").replace(/\s*\(.*$/, "").trim();
}

const NO_ACTIVATE: Activate = () => {};

/**
 * The language switch under the main buttons (ui.md §6, owner's decision
 * 2026-12-09): one button per language, the current one lit.
 */
function LanguageSwitch(props: { onLocale?: (locale: Locale) => void }) {
  const current = getLocale();
  return (
    <div class="fe-lang" role="group" aria-label={t("menu.language")}>
      {LOCALES.map((locale) => (
        <button
          type="button"
          key={locale}
          class={`fe-btn${locale === current ? " is-on" : ""}`}
          aria-pressed={locale === current}
          data-fe={`lang:${locale}`}
          onClick={() => props.onLocale?.(locale)}
        >
          {locale.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

/**
 * The panels the page leaves out: a browser has nothing to quit to, the mode
 * and the player count have one value each, and NEW GAME only reset picks
 * that are one press away.
 */
const NOT_DRAWN: readonly string[] = [
  "frontend_panel_new_game",
  "frontend_panel_quit",
  "frontend_panel_game_mode",
  "frontend_panel_players",
  // Metropolis: a match over the internet is the Multiplayer tab's (ui.md §3).
  "frontend_panel_host",
  "frontend_panel_join",
];
/** What acts on the solo match and its progress: not on the Multiplayer tab. */
const SOLO_ONLY: readonly string[] = ["frontend_panel_load_game", "frontend_panel_save_game"];
const TABS: readonly (readonly [MenuTab, "tab.solo" | "tab.online"])[] = [
  ["solo", "tab.solo"],
  ["online", "tab.online"],
];

/**
 * The two tabs over the arena list (menu-mode-tabs.md, owner's decision
 * 2026-12-11): Single Player, and Multiplayer with the online panel.
 */
function Tabs(props: { tab: MenuTab; onTab?: (tab: MenuTab) => void }) {
  return (
    <div class="fe-tabs" role="tablist" aria-label={t("tab.list")}>
      {TABS.map(([tab, key]) => (
        <button
          type="button"
          key={tab}
          role="tab"
          class={`fe-btn fe-tab${tab === props.tab ? " is-on" : ""}`}
          aria-selected={tab === props.tab ? "true" : "false"}
          data-fe={`tab:${tab}`}
          onClick={() => props.onTab?.(tab)}
        >
          {t(key)}
        </button>
      ))}
    </div>
  );
}
/** The buttons under the arena list. */
const ACTIONS: readonly string[] = ["frontend_panel_briefing", "frontend_panel_start"];

/** The bottom group of a side: a player's column or the Sky Captain. */
function Side(props: {
  screen: FeScreen;
  side: "left" | "right";
  fire: Activate;
  inert?: boolean;
}) {
  const g = groupOf(props.screen, props.side);
  if (g.key === "sky_captain") {
    return <LevelPanel screen={props.screen} group={g} onActivate={props.fire} />;
  }
  return (
    <LoadoutPanel
      screen={props.screen}
      role={props.side}
      group={g}
      onActivate={props.fire}
      inert={props.inert}
    />
  );
}

export function FrontScreen({
  screen,
  onActivate,
  onLocale,
  tab = "solo",
  online,
  onTab,
  onlineHandlers,
}: {
  screen: FeScreen;
  /** The selected tab; the networked set (`screen.net`) has none. */
  tab?: MenuTab;
  /** The online panel's state, drawn on the Multiplayer tab. */
  online?: OnlineState;
  onTab?: (tab: MenuTab) => void;
  onlineHandlers?: OnlineHandlers;
  onActivate?: Activate;
  /** The language switch was pressed (index.ts stores it and re-renders). */
  onLocale?: (locale: Locale) => void;
}) {
  const fire = onActivate ?? NO_ACTIVATE;
  const role: GroupRole = "main";
  const g: FeGroup = groupOf(screen, role);
  // The Multiplayer page: the tab's, never the networked set's.
  const multi = tab === "online" && online !== undefined && !screen.net;
  const busy = multi && online.busy;

  /** Panel `i` as a button, or null where the model keeps it off the screen. */
  const button = (i: number): JSX.Element | null => {
    const f = panelFlags(screen, g, i);
    // 0x0040aa87: only the disabled bit keeps a panel off the screen; a
    // hidden one is drawn and refuses the click.
    if (f & FLAG_DISABLED) return null;
    const name = panelName(g.panels[i].plain?.label);
    if (name === "") return null;
    return (
      <button
        type="button"
        key={i}
        class="fe-btn"
        disabled={(f & FLAG_HIDDEN) !== 0}
        data-fe={`${g.key}:${i}`}
        data-hit={`${g.key}:${i}`}
        onClick={() => fire(role, i)}
      >
        {original(name)}
      </button>
    );
  };

  // The main buttons, in the blocks the original spaces them in: a new block
  // wherever the next button does not sit right under the last one.
  const blocks: JSX.Element[] = [];
  let block: JSX.Element[] = [];
  let lastY = -1;
  const actions: JSX.Element[] = [];
  for (let i = 0; i < g.panels.length; i++) {
    const p = g.panels[i];
    if (NOT_DRAWN.includes(p.callback)) continue;
    if (multi && SOLO_ONLY.includes(p.callback)) continue;
    const b = button(i);
    if (!b) continue;
    if (ACTIONS.includes(p.callback)) {
      // A networked match starts when the two are linked: no START there.
      if (!multi) actions.push(b);
      continue;
    }
    if (block.length > 0 && p.y - lastY > p.h) {
      blocks.push(
        <div class="fe-nav-block" key={blocks.length}>
          {block}
        </div>,
      );
      block = [];
    }
    block.push(b);
    lastY = p.y;
  }
  if (block.length > 0) {
    blocks.push(
      <div class="fe-nav-block" key={blocks.length}>
        {block}
      </div>,
    );
  }

  const net = g.extra?.name === "frontend_group_extra_409e70";
  return (
    <div
      class={`fe-screen${screen.net ? " is-net" : ""}${multi ? " is-multi" : ""}`}
      data-fe="screen"
    >
      <div class="fe-dossier">
        <nav class="fe-nav">
          {net ? <ConnectedTo peer={screen.net?.peer ?? ""} /> : null}
          {blocks}
          <LanguageSwitch onLocale={onLocale} />
        </nav>
        <div class="fe-picks">
          {screen.net ? null : <Tabs tab={tab} onTab={onTab} />}
          <MapPanel
            screen={screen}
            group={groupOf(screen, "radio")}
            onActivate={fire}
            inert={busy}
          />
          {actions.length > 0 ? <div class="fe-actions">{actions}</div> : null}
        </div>
      </div>
      <Side screen={screen} side="left" fire={fire} inert={busy} />
      {multi ? (
        <OnlinePanelView online={online} handlers={onlineHandlers} />
      ) : (
        <Side screen={screen} side="right" fire={fire} />
      )}
    </div>
  );
}
